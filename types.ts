export enum ParticleShape {
  SPHERE = 'sphere',
  CUBE = 'cube',
  HEART = 'heart',
  FLOWER = 'flower',
  SATURN = 'saturn',
  DNA = 'dna',
  FIREWORK = 'firework'
}

export interface ParticleState {
  shape: ParticleShape;
  color: string;
  expansion: number; // 0.1 to 3.0
  rotationSpeed: number;
}

export interface GeminiControlProps {
  onUpdate: (updates: Partial<ParticleState>) => void;
  currentApiKey: string | null;
  onApiKeyNeeded: () => void;
}
