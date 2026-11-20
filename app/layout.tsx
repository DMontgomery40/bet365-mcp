import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'bet365 MCP | Internal engineering prototype',
  description: 'Internal engineering reference for the bet365 MCP prototype, its canonical field evidence, and integration status.',
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
  icons: {
    icon: [
      { url: '/bet365-icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/bet365-icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/bet365-icon-180.png', sizes: '180x180', type: 'image/png' }],
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
