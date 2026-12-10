// Point d'entree des Pages Functions : /api/* est traite par le routeur.
import { handle } from './_lib/router.js';

export const onRequest = (context) => handle(context.request, context.env, context);
export default {
  fetch: (request, env, ctx) => handle(request, env, ctx)
};
