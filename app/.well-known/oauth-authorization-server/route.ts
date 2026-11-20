import { authorizationServerMetadata } from '@/src/auth/devServer'
export const dynamic = 'force-dynamic'
export const GET = () => authorizationServerMetadata()
