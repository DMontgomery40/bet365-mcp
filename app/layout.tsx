import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'bet365 MCP',
  description: 'bet365 for AI assistants: odds, bet slips, bets, cash out, promotions, balance and safer gambling over the Model Context Protocol.',
  robots: { index: false, follow: false },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
