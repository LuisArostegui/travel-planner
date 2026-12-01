import { handleApi } from './api.ts'
import type { Env } from './env.ts'

// wrangler.jsonc runs the Worker first only for /api/*; every other path is a static asset.
export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleApi(request, env)
  },
} satisfies ExportedHandler<Env>
