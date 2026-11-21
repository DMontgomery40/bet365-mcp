import { confirmGet, confirmPost } from '@/src/betting/confirmPage'
export const dynamic = 'force-dynamic'
// An approval holds its claim on a bet for APPROVAL_CLAIM_SECONDS (src/betting/quote.ts), which is
// this limit plus a margin: a request the platform stops here has let go of it by then.
export const maxDuration = 60
type P = { params: Promise<{ quoteId: string }> }
export async function GET(req: Request, { params }: P) {
  return confirmGet((await params).quoteId, new URL(req.url).searchParams.get('t') ?? '', req)
}
export async function POST(req: Request, { params }: P) {
  return confirmPost((await params).quoteId, req)
}
