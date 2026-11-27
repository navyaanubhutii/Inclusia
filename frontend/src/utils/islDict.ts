/**
 * Inclusia ISL Gesture Dictionary
 * Sources:
 * 1. Animated ISL GIFs & Vivit landmark photos from `/isl_gestures/`
 * 2. Letters A-Z fingerspelling from `/isl_gestures/letters/`
 * 3. Hindi Devanagari fingerspelling from `/isl_gestures/hindi_letters/`
 */

const LOCAL_BASE = '/isl_gestures';
const WORDS_BASE = `${LOCAL_BASE}/words`;

export const LETTER_PATHS: Record<string, string> = {};
'abcdefghijklmnopqrstuvwxyz'.split('').forEach((ch) => {
  LETTER_PATHS[ch.toUpperCase()] = `${LOCAL_BASE}/letters/${ch}.jpg`;
});

export const WORD_GIFS: Record<string, string> = {
  'ADDRESS': `${WORDS_BASE}/address.gif`,
  'AHMEDABAD': `${WORDS_BASE}/ahemdabad.gif`,
  'ALL': `${WORDS_BASE}/all.gif`,
  'ANGRY': `${WORDS_BASE}/are you angry.gif`,
  'HUNGRY': `${WORDS_BASE}/are you hungry.gif`,
  'ASSAM': `${WORDS_BASE}/assam.gif`,
  'AUGUST': `${WORDS_BASE}/august.gif`,
  'BANANA': `${WORDS_BASE}/banana.gif`,
  'BANARAS': `${WORDS_BASE}/banaras.gif`,
  'BANGALORE': `${WORDS_BASE}/banglore.gif`,
  'CAREFUL': `${WORDS_BASE}/be careful.gif`,
  'BRIDGE': `${WORDS_BASE}/bridge.gif`,
  'CAT': `${WORDS_BASE}/cat.gif`,
  'CHRISTMAS': `${WORDS_BASE}/christmas.gif`,
  'CHURCH': `${WORDS_BASE}/church.gif`,
  'CLINIC': `${WORDS_BASE}/cilinic.gif`,
  'DASARA': `${WORDS_BASE}/dasara.gif`,
  'DECEMBER': `${WORDS_BASE}/december.gif`,
  'HOMEWORK': `${WORDS_BASE}/did you finish homework.gif`,
  'MONEY': `${WORDS_BASE}/do you have money.gif`,
  'DRINK': `${WORDS_BASE}/do you want something to drink.gif`,
  'TV': `${WORDS_BASE}/do you watch TV.gif`,
  'WORRY': `${WORDS_BASE}/dont worry.gif`,
  'FLOWER': `${WORDS_BASE}/flower is beautiful.gif`,
  'AFTERNOON': `${WORDS_BASE}/good afternoon.gif`,
  'MORNING': `${WORDS_BASE}/good morning.gif`,
  'QUESTION': `${WORDS_BASE}/good question.gif`,
  'GRAPES': `${WORDS_BASE}/grapes.gif`,
  'HELLO': `${WORDS_BASE}/hello.gif`,
  'HI': `${WORDS_BASE}/hello.gif`,
  'HINDU': `${WORDS_BASE}/hindu.gif`,
  'HYDERABAD': `${WORDS_BASE}/hyderabad.gif`,
  'FINE': `${WORDS_BASE}/i am fine.gif`,
  'SORRY': `${WORDS_BASE}/i am sorry.gif`,
  'THINK': `${WORDS_BASE}/i am thinking.gif`,
  'TIRED': `${WORDS_BASE}/i am tired.gif`,
  'THEATRE': `${WORDS_BASE}/i go to a theatre.gif`,
  'PINK': `${WORDS_BASE}/i like pink colour.gif`,
  'JOB': `${WORDS_BASE}/job.gif`,
  'JULY': `${WORDS_BASE}/july.gif`,
  'JUNE': `${WORDS_BASE}/june.gif`,
  'KARNATAKA': `${WORDS_BASE}/karnataka.gif`,
  'KERALA': `${WORDS_BASE}/kerala.gif`,
  'KRISHNA': `${WORDS_BASE}/krishna.gif`,
  'LUNCH': `${WORDS_BASE}/lets go for lunch.gif`,
  'MANGO': `${WORDS_BASE}/mango.gif`,
  'MAY': `${WORDS_BASE}/may.gif`,
  'MUMBAI': `${WORDS_BASE}/mumbai.gif`,
  'NAGPUR': `${WORDS_BASE}/nagpur.gif`,
  'MEET': `${WORDS_BASE}/nice to meet you.gif`,
  'OPEN': `${WORDS_BASE}/open the door.gif`,
  'PAKISTAN': `${WORDS_BASE}/pakistan.gif`,
  'POLICE': `${WORDS_BASE}/police station.gif`,
  'PUNE': `${WORDS_BASE}/pune.gif`,
  'PUNJAB': `${WORDS_BASE}/punjab.gif`,
  'SATURDAY': `${WORDS_BASE}/saturday.gif`,
  'HELP': `${WORDS_BASE}/shall I help you.gif`,
  'SHOP': `${WORDS_BASE}/shop.gif`,
  'SIGN': `${WORDS_BASE}/sign language interpreter.gif`,
  'SIT': `${WORDS_BASE}/sit down.gif`,
  'STAND': `${WORDS_BASE}/stand up.gif`,
  'CARE': `${WORDS_BASE}/take care.gif`,
  'TEMPLE': `${WORDS_BASE}/temple.gif`,
  'THURSDAY': `${WORDS_BASE}/thursday.gif`,
  'TOILET': `${WORDS_BASE}/toilet.gif`,
  'BATHROOM': `${WORDS_BASE}/where is the bathroom.gif`,
  'TOMATO': `${WORDS_BASE}/tomato.gif`,
  'TUESDAY': `${WORDS_BASE}/tuesday.gif`,
  'USA': `${WORDS_BASE}/usa.gif`,
  'VILLAGE': `${WORDS_BASE}/village.gif`,
  'WEDNESDAY': `${WORDS_BASE}/wednesday.gif`,
  'PROBLEM': `${WORDS_BASE}/what is the problem.gif`,
  'DATE': `${WORDS_BASE}/what is today's date.gif`,
  'FATHER': `${WORDS_BASE}/what is your father do.gif`,
  'NAME': `${WORDS_BASE}/what is your name.gif`,
  'WRONG': `${WORDS_BASE}/you are wrong.gif`,
};

export const WORD_STILLS: Record<string, string> = {
  'AFTERNOON': 'afternoon.jpg',
  'ANIMAL': 'animal.jpg',
  'BAD': 'bad.jpg',
  'BEAUTIFUL': 'beautiful.jpg',
  'BIG': 'big.jpg',
  'BIRD': 'bird.jpg',
  'BLIND': 'blind.jpg',
  'CAT': 'cat.jpg',
  'CHEAP': 'cheap.jpg',
  'CLOTHING': 'clothing.jpg',
  'COLD': 'cold.jpg',
  'COW': 'cow.jpg',
  'CURVED': 'curved.jpg',
  'DEAF': 'deaf.jpg',
  'DOG': 'dog.jpg',
  'DRESS': 'dress.jpg',
  'DRY': 'dry.jpg',
  'EVENING': 'evening.jpg',
  'EXPENSIVE': 'expensive.jpg',
  'FAMOUS': 'famous.jpg',
  'FAST': 'fast.jpg',
  'FEMALE': 'female.jpg',
  'FISH': 'fish.jpg',
  'FLAT': 'flat.jpg',
  'FRIDAY': 'friday.jpg',
  'GOOD': 'good.jpg',
  'HAPPY': 'happy.jpg',
  'HAT': 'hat.jpg',
  'HEALTHY': 'healthy.jpg',
  'HORSE': 'horse.jpg',
  'HOT': 'hot.jpg',
  'HOUR': 'hour.jpg',
  'LIGHT': 'light.jpg',
  'LONG': 'long.jpg',
  'LOVE': 'love.jpg',
  'LOOSE': 'loose.jpg',
  'LOUD': 'loud.jpg',
  'MINUTE': 'minute.jpg',
  'MONDAY': 'monday.jpg',
  'MONTH': 'month.jpg',
  'MORNING': 'morning.jpg',
  'MOUSE': 'mouse.jpg',
  'NARROW': 'narrow.jpg',
  'NEW': 'new.jpg',
  'NIGHT': 'night.jpg',
  'OLD': 'old.jpg',
  'PANT': 'pant.jpg',
  'POCKET': 'pocket.jpg',
  'QUIET': 'quiet.jpg',
  'SAD': 'sad.jpg',
  'SATURDAY': 'saturday.jpg',
  'SECOND': 'second.jpg',
  'SHIRT': 'shirt.jpg',
  'SHOES': 'shoes.jpg',
  'SHORT': 'short.jpg',
  'SICK': 'sick.jpg',
  'SKIRT': 'skirt.jpg',
  'SLOW': 'slow.jpg',
  'SMALL': 'small.jpg',
  'SUIT': 'suit.jpg',
  'SUNDAY': 'sunday.jpg',
  'T_SHIRT': 't_shirt.jpg',
  'TALL': 'tall.jpg',
  'THURSDAY': 'thursday.jpg',
  'TIME': 'time.jpg',
  'TODAY': 'today.jpg',
  'TOMORROW': 'tomorrow.jpg',
  'TUESDAY': 'tuesday.jpg',
  'UGLY': 'ugly.jpg',
  'WARM': 'warm.jpg',
  'WEDNESDAY': 'wednesday.jpg',
  'WEEK': 'week.jpg',
  'WET': 'wet.jpg',
  'WIDE': 'wide.jpg',
  'YEAR': 'year.jpg',
  'YESTERDAY': 'yesterday.jpg',
  'YOUNG': 'young.jpg',
};

export const HINDI_TO_ENGLISH: Record<string, string> = {
  'namaste': 'hello',
  'namaskar': 'hello',
  'shikshak': 'teacher',
  'adhyapak': 'teacher',
  'chhatra': 'student',
  'kitab': 'book',
  'pustak': 'book',
  'padhna': 'read',
  'padhte': 'read',
  'likhna': 'write',
  'aaj': 'today',
  'kal': 'tomorrow',
  'haan': 'yes',
  'nahi': 'no',
  'nahin': 'no',
  'dhanyawad': 'thankyou',
  'shukriya': 'thankyou',
  'madad': 'help',
  'kaise': 'how',
  'kya': 'what',
  'kahan': 'where',
  'kab': 'when',
  'kyun': 'why',
  'achha': 'good',
  'pyaar': 'love',
  'bharat': 'india',
};

export interface GestureFrame {
  url: string;
  type: 'gif' | 'still' | 'letter' | 'hindi_letter';
  label: string;
  word?: string;
}

export function lookupWord(word: string): GestureFrame | null {
  const key = word.toUpperCase();

  if (WORD_GIFS[key]) {
    return { url: WORD_GIFS[key], type: 'gif', label: key };
  }

  if (WORD_STILLS[key]) {
    return { url: `${LOCAL_BASE}/words_vivit/${WORD_STILLS[key]}`, type: 'still', label: key };
  }

  return null;
}

export function fingerspell(word: string): GestureFrame[] {
  const result: GestureFrame[] = [];
  word
    .split('')
    .forEach((ch) => {
      const upper = ch.toUpperCase();
      if (/[A-Z]/.test(upper)) {
        const path = LETTER_PATHS[upper];
        if (path) {
          result.push({ url: path, type: 'letter', label: upper });
        }
      } else if (/[\u0900-\u097F]/.test(ch)) {
        const hex = ch.charCodeAt(0).toString(16).padStart(4, '0');
        result.push({
          url: `${LOCAL_BASE}/hindi_letters/${hex}.jpg`,
          type: 'hindi_letter',
          label: ch,
        });
      }
    });
  return result;
}
