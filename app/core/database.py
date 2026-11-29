from typing import Generator
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker, Session
from app.core.config import settings

# Engine configuration: handle sqlite vs PostgreSQL specific connection parameters
engine_kwargs = {}
if settings.DATABASE_URL.startswith("sqlite"):
    engine_kwargs["connect_args"] = {"check_same_thread": False}
else:
    engine_kwargs["pool_pre_ping"] = True
    engine_kwargs["pool_recycle"] = 300

engine = create_engine(settings.DATABASE_URL, **engine_kwargs)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency that provides a transactional database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Initialize database tables after registering all ORM models with Base.metadata."""
    import app.models  # noqa: F401 - ensures all models are imported and registered on Base.metadata
    Base.metadata.create_all(bind=engine)

    # Safe, idempotent schema migrations for existing Neon PostgreSQL tables
    if not str(engine.url).startswith("sqlite"):
        from sqlalchemy import text
        table_migrations = [
            # Phase 1: classroom_id on teacher_materials (original migration)
            "ALTER TABLE teacher_materials ADD COLUMN IF NOT EXISTS classroom_id VARCHAR(100) DEFAULT 'main_classroom';",
            # Phase 2: new columns on teacher_materials
            "ALTER TABLE teacher_materials ADD COLUMN IF NOT EXISTS teacher_id INTEGER;",
            "ALTER TABLE teacher_materials ADD COLUMN IF NOT EXISTS description TEXT;",
            "ALTER TABLE teacher_materials ADD COLUMN IF NOT EXISTS subject VARCHAR(100);",
            "ALTER TABLE teacher_materials ADD COLUMN IF NOT EXISTS mime_type VARCHAR(100);",
            "ALTER TABLE teacher_materials ADD COLUMN IF NOT EXISTS file_size_bytes INTEGER;",
            "ALTER TABLE teacher_materials ADD COLUMN IF NOT EXISTS is_published BOOLEAN DEFAULT TRUE;",
            # Phase 3: parent_email on users
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS parent_email VARCHAR(255);",
        ]
        for sql in table_migrations:
            try:
                with engine.begin() as conn:
                    conn.execute(text(sql))
            except Exception as e:
                print(f"Database migration note (safe): {sql[:60]}... -> {e}")

        # Phase 4: PostgreSQL ENUM values cannot be added inside a transaction block.
        # Run in AUTOCOMMIT isolation level.
        enum_values = ["pdf", "ppt", "docx", "audio", "video", "image"]
        try:
            with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
                for val in enum_values:
                    try:
                        conn.execute(text(f"ALTER TYPE materialtype ADD VALUE IF NOT EXISTS '{val}';"))
                    except Exception as enum_err:
                        # Some versions or poolers might not support IF NOT EXISTS on ALTER TYPE
                        print(f"Database enum migration note (safe): '{val}' -> {enum_err}")
        except Exception as e:
            print(f"Database enum autocommit connection note (safe): {e}")

    # Seed baseline default accounts and classroom if not already present
    try:
        from app.models.user import User, Classroom, ClassroomEnrollment
        from app.core.security import get_password_hash
        with SessionLocal() as db:
            # Seed default teacher if not exists
            teacher = db.query(User).filter(User.email == "teacher@inclusia.edu").first()
            if not teacher:
                teacher = User(
                    email="teacher@inclusia.edu",
                    hashed_password=get_password_hash("teacher123"),
                    name="Teacher Sharma",
                    role="teacher",
                    accessibility_mode="universal",
                )
                db.add(teacher)
                db.flush()

            # Seed main classroom if not exists
            classroom = db.query(Classroom).filter(Classroom.id == "main_classroom").first()
            if not classroom:
                classroom = Classroom(
                    id="main_classroom",
                    name="Main Inclusive Classroom",
                    teacher_id=teacher.id,
                )
                db.add(classroom)
                db.flush()

            # Seed default blind student if not exists
            blind_student = db.query(User).filter(User.email == "blind_student@inclusia.edu").first()
            if not blind_student:
                blind_student = User(
                    email="blind_student@inclusia.edu",
                    hashed_password=get_password_hash("student123"),
                    name="Aarav (Blind Track)",
                    role="student",
                    accessibility_mode="blind",
                )
                db.add(blind_student)
                db.flush()
                # Enroll in main_classroom
                db.add(ClassroomEnrollment(classroom_id=classroom.id, student_id=blind_student.id))

            # Seed default deaf student if not exists
            deaf_student = db.query(User).filter(User.email == "deaf_student@inclusia.edu").first()
            if not deaf_student:
                deaf_student = User(
                    email="deaf_student@inclusia.edu",
                    hashed_password=get_password_hash("student123"),
                    name="Priya (Deaf Track)",
                    role="student",
                    accessibility_mode="deaf",
                )
                db.add(deaf_student)
                db.flush()
                # Enroll in main_classroom
                db.add(ClassroomEnrollment(classroom_id=classroom.id, student_id=deaf_student.id))

            db.commit()
    except Exception as e:
        print(f"Initial seed notice (safe): {e}")
