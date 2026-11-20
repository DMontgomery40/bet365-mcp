import { confirmGet, confirmPost } from '@/src/betting/confirmPage'
export const dynamic = 'force-dynamic'
type P = { params: Promise<{ quoteId: string }> }
export async function GET(req: Request, { params }: P) {
  return confirmGet((await params).quoteId, new URL(req.url).searchParams.get('t') ?? '', req)
}
export async function POST(req: Request, { params }: P) {
  return confirmPost((await params).quoteId, req)
}
