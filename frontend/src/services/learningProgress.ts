import { getAuthToken, getCurrentUser } from './authApi';
import { API_BASE, fetchWithTimeout, getSelectedClassroom } from './apiConfig';

export type SavedProgress = Record<string, {score:number;total:number;completedAt:string}>;
export type Scope = {studentId:number; classroomId:string};
export type ProgressEvent = {lesson_key:string;accessibility_mode:'blind'|'deaf';sections_seen:number;answers:number[]};
type ProgressRow = {lesson_id:string; status:string; quiz_score:number|null; quiz_total:number; updated_at:string};
type Pending = {id:string; event:ProgressEvent};
const GUEST_KEY='inclusia_learning_progress_v1';
const key=(s:Scope|null)=>s ? 'inclusia_progress_v2:'+s.studentId+':'+encodeURIComponent(s.classroomId) : GUEST_KEY;
const queueKey=(s:Scope)=>key(s)+':queue';
export const PROGRESS_EVENT='inclusia:learning-progress';
const memory = new Map<string,unknown>();
const flushing=new Set<string>();
export function currentProgressScope():Scope|null {
  const user=getCurrentUser();
  if(user?.role!=='student') return null;
  const classroomId=getSelectedClassroom(user.classrooms);
  return classroomId ? {studentId:user.id,classroomId} : null;
}
export function sameScope(a:Scope|null,b:Scope|null){
  return a?.studentId===b?.studentId && a?.classroomId===b?.classroomId;
}
function read<T>(k:string,fallback:T):T {
  try { const raw=localStorage.getItem(k); if(raw!==null)return JSON.parse(raw) as T; }catch{/* offline/session-only */}
  return (memory.get(k) as T|undefined)??fallback;
}
function write<T>(k:string,value:T) {
  memory.set(k,value);
  try{localStorage.setItem(k,JSON.stringify(value));}catch{/* keep in memory */}
}
export function readProgress(scope:Scope|null):SavedProgress {
  const data=read<SavedProgress>(key(scope),{});
  return data && typeof data==='object'&&!Array.isArray(data)?data:{};
}
export function saveCompletion(scope:Scope|null, lessonId:string,score:number,total:number) {
  const progress=readProgress(scope);
  progress[lessonId]={score:Math.max(score,progress[lessonId]?.score||0),total,completedAt:new Date().toISOString()};
  write(key(scope),progress);
  return progress;
}
function queue(scope:Scope):Pending[] {
  const data=read<Pending[]>(queueKey(scope),[]);
  return Array.isArray(data)?data:[];
}
export function hasPending(scope:Scope){return queue(scope).length>0;}
export function enqueueProgress(scope:Scope|null,event:ProgressEvent) {
  if(!scope||!sameScope(scope,currentProgressScope()))return;
  const pending=queue(scope);
  if(!pending.some(p=>JSON.stringify(p.event)===JSON.stringify(event))){
    pending.push({id:globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random(),event});
    write(queueKey(scope),pending);
  }
  window.dispatchEvent(new Event(PROGRESS_EVENT));
  void flushProgress(scope);
}
function url(scope:Scope){return API_BASE+'/classroom/'+encodeURIComponent(scope.classroomId)+'/progress';}
function mergeCompleted(scope:Scope,rows:ProgressRow[]){
  const progress=readProgress(scope);
  rows.filter(r=>r.status==='completed').forEach(r=>{
    const score=Math.round((r.quiz_score??0)*r.quiz_total/100);
    if(!progress[r.lesson_id]||score>progress[r.lesson_id].score)
      progress[r.lesson_id]={score,total:r.quiz_total,completedAt:r.updated_at};
  });
  write(key(scope),progress);
}
export async function refreshProgress(scope:Scope){
  const token=getAuthToken();
  if(!token||!sameScope(scope,currentProgressScope()))return;
  try{
    const res=await fetchWithTimeout(url(scope),{headers:{Authorization:'Bearer '+token}});
    if(res.ok&&token===getAuthToken()&&sameScope(scope,currentProgressScope())){
      mergeCompleted(scope,await res.json());
      window.dispatchEvent(new Event(PROGRESS_EVENT));
    }
  }catch{/* previously saved progress remains available */}
}
export async function flushProgress(scope:Scope){
  const k=queueKey(scope), token=getAuthToken();
  if(!token||flushing.has(k)||!sameScope(scope,currentProgressScope()))return;
  flushing.add(k);
  try{
    const rejected=new Set<string>();
    while(token===getAuthToken()&&sameScope(scope,currentProgressScope())){
      const first=queue(scope).find(p=>!rejected.has(p.id));if(!first)break;
      const res=await fetchWithTimeout(url(scope),{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(first.event)});
      // A lesson changed or was unpublished: retain the event without blocking
      // newer progress from other lessons. Network/auth errors wait for retry.
      if(res.status===404||res.status===422){rejected.add(first.id);continue;}
      if(!res.ok)break;
      const row:ProgressRow=await res.json();
      mergeCompleted(scope,[row]);
      write(k,queue(scope).filter(p=>p.id!==first.id));
      window.dispatchEvent(new Event(PROGRESS_EVENT));
    }
  }catch{/* retry on reconnect/focus or the next activity */}
  finally{flushing.delete(k);}
}
