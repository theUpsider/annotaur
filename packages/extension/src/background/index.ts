import { bootstrap } from './bootstrap.js';

bootstrap().catch((err: unknown) => {
  console.error('[Annotaur] background bootstrap failed', err);
});
