/**
 * Names of all registered icons. Kept free of asset imports so the content schema
 * (src/content.config.ts) can validate icon names without loading SVG files.
 * Every name here must have a matching entry in `src/lib/icons.ts` (type-checked there).
 */
export const iconNames = [
  'arduino',
  'fastapi',
  'github',
  'linkedin',
  'linux',
  'mail',
  'opencv',
  'python',
  'pytorch',
  'raspberrypi',
  'typescript',
] as const;

export type IconName = (typeof iconNames)[number];
