export const ARENA_RADIUS = 11.2;
export const GRAVITY = -34;
export const ROUND_TIME_SECONDS = 75;
export const DEFAULT_ROUNDS_TO_WIN = 2;
export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;

export const FIGHTERS = {
  eliminator: {
    id: 'eliminator',
    name: 'Eliminator',
    title: 'Cyber Juggernaut',
    tagline: 'Heavy armor, plasma gauntlets, seismic shockwaves.',
    primaryColor: '#ff2e4c',
    secondaryColor: '#1e2433',
    glowColor: '#ff5c77',
    maxHp: 120,
    moveSpeed: 6.3,
    jumpVel: 12.6,
    dashSpeed: 15.5,
    lightDmg: 9,
    heavyDmg: 18,
    specialDmg: 32,
    lightCooldown: 0.34,
    heavyCooldown: 0.68,
    attackRange: 2.4,
    heavyRange: 2.75,
    specialRadius: 4.8,
    specialName: 'Plasma Shockwave',
    knockbackScale: 1.15
  },
  arnav: {
    id: 'arnav',
    name: 'Arnav',
    title: 'Golden Striker',
    tagline: 'Blazing combo speed, dragon kicks, unstoppable rush.',
    primaryColor: '#ffb703',
    secondaryColor: '#3a0ca3',
    glowColor: '#ffd166',
    maxHp: 105,
    moveSpeed: 7.6,
    jumpVel: 13.5,
    dashSpeed: 18.0,
    lightDmg: 8,
    heavyDmg: 15,
    specialDmg: 29,
    lightCooldown: 0.25,
    heavyCooldown: 0.56,
    attackRange: 2.25,
    heavyRange: 2.6,
    specialRadius: 4.0,
    specialName: 'Dragon Blitz',
    knockbackScale: 1.0
  },
  frostyy: {
    id: 'frostyy',
    name: 'Frostyy',
    title: 'Cryo Duelist',
    tagline: 'Crystalline blade strikes and chilling Glacial Nova.',
    primaryColor: '#00e5ff',
    secondaryColor: '#0e2942',
    glowColor: '#80f5ff',
    maxHp: 112,
    moveSpeed: 6.9,
    jumpVel: 13.0,
    dashSpeed: 16.5,
    lightDmg: 8.5,
    heavyDmg: 16,
    specialDmg: 27,
    lightCooldown: 0.29,
    heavyCooldown: 0.62,
    attackRange: 2.5,
    heavyRange: 2.85,
    specialRadius: 5.0,
    specialName: 'Glacial Nova',
    knockbackScale: 1.05,
    appliesChill: true
  }
};

export const FIGHTER_ORDER = ['eliminator', 'arnav', 'frostyy'];

export const GIRLS = {
  moon: {
    id: 'moon',
    name: 'Moon',
    title: 'Celestial Empress',
    primaryColor: '#c77dff',
    accentColor: '#e0aaff',
    badge: '🌙',
    podiumAngle: -Math.PI * 0.78,
    victoryLine: 'Moon crowns her champion under the starlight!'
  },
  suzu: {
    id: 'suzu',
    name: 'Suzu',
    title: 'Sakura Idol',
    primaryColor: '#ff6b9d',
    accentColor: '#ffd6e7',
    badge: '🔔',
    podiumAngle: -Math.PI * 0.58,
    victoryLine: 'Suzu rings the golden bells for her champion!'
  },
  biryani: {
    id: 'biryani',
    name: 'Biryani',
    title: 'Royal Spice Queen',
    primaryColor: '#f4a261',
    accentColor: '#2ec4b6',
    badge: '👑',
    podiumAngle: -Math.PI * 0.42,
    victoryLine: 'Biryani honors the boldest warrior in the arena!'
  },
  oreo: {
    id: 'oreo',
    name: 'Oreo',
    title: 'Velvet Star',
    primaryColor: '#f8f9fa',
    accentColor: '#343a40',
    badge: '✨',
    podiumAngle: -Math.PI * 0.22,
    victoryLine: 'Oreo steps down for the slickest fighter alive!'
  }
};

export const GIRL_ORDER = ['moon', 'suzu', 'biryani', 'oreo'];
