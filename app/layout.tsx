import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Almaniq | Curiosidades, Historia y Tendencias Globales',
  description: 'Descubre curiosidades, efemérides históricas y tendencias globales día a día con Almaniq.',
  icons: {
    icon: '/favicon.svg',
    shortcut: '/favicon.svg',
    apple: '/favicon.svg',
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="es">
      <head>
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="shortcut icon" href="/favicon.svg" />
        <link rel="apple-touch-icon" href="/favicon.svg" />
      </head>
      <body>{children}</body>
    </html>
  )
}
