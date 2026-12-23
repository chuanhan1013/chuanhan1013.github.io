/**
 * Icon registry.
 *
 * Logos come from the pinned `devicon` npm package and are bundled at build time. To add one, import
 * `devicon/icons/<name>/<name>-original.svg?url` below, and add its name here and in `icon-names.ts`.
 */
import arduino from 'devicon/icons/arduino/arduino-original.svg?url';
import fastapi from 'devicon/icons/fastapi/fastapi-original.svg?url';
import github from 'devicon/icons/github/github-original.svg?url';
import linkedin from 'devicon/icons/linkedin/linkedin-plain.svg?url';
import linux from 'devicon/icons/linux/linux-original.svg?url';
import opencv from 'devicon/icons/opencv/opencv-original.svg?url';
import python from 'devicon/icons/python/python-original.svg?url';
import pytorch from 'devicon/icons/pytorch/pytorch-original.svg?url';
import raspberrypi from 'devicon/icons/raspberrypi/raspberrypi-original.svg?url';
import typescript from 'devicon/icons/typescript/typescript-original.svg?url';
import mail from '@/assets/icons/ui/mail.svg?url';
import type { IconName } from './icon-names';

export type { IconName } from './icon-names';

const urls: Record<IconName, string> = {
  arduino,
  fastapi,
  github,
  linkedin,
  linux,
  mail,
  opencv,
  python,
  pytorch,
  raspberrypi,
  typescript,
};

export const iconUrl = (name: IconName): string => urls[name];
