// Vercel Function entry: every path is rewritten here (vercel.json) and handled by the router.
// Runs the compiled server from dist/ (npm run build).
import { route } from '../dist/src/http/router.js'

const handle = (request) => route(request)
export { handle as GET, handle as POST, handle as DELETE, handle as OPTIONS, handle as PUT }
export const config = { maxDuration: 60 }
