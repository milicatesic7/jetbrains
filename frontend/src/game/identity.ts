import blue from '../avatars/blue.png';
import green from '../avatars/green.png';
import orange from '../avatars/orange.png';
import pink from '../avatars/pink.png';
import purple from '../avatars/purple.png';
import yellow from '../avatars/yellow.png';

export const AVATARS = {
  blue: { image: blue, color: '#00AEEF', name: 'Blue Codee' },
  green: { image: green, color: '#00C875', name: 'Green Codee' },
  orange: { image: orange, color: '#FF7900', name: 'Orange Codee' },
  pink: { image: pink, color: '#F20B59', name: 'Pink Codee' },
  purple: { image: purple, color: '#8B35F5', name: 'Purple Codee' },
  yellow: { image: yellow, color: '#E6F000', name: 'Yellow Codee' },
} as const;

export type AvatarId = keyof typeof AVATARS;
export const AVATAR_IDS = Object.keys(AVATARS) as AvatarId[];
export function isAvatarId(value: string): value is AvatarId {
  return value in AVATARS;
}
