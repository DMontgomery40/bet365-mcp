// Authorization Server Metadata (RFC 8414) for the development sign-in; 404 once `AUTH_ISSUER` is set.
// Behaviour and references are in `src/auth/devServer.ts`.
import { authorizationServerMetadata } from '@/src/auth/devServer'
export const dynamic = 'force-dynamic'
export const GET = () => authorizationServerMetadata()
