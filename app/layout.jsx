import './globals.css';
export const metadata = {
  title: 'Billfolio | Monthly Bill Manager',
  description: 'Manage entrusted funds, bill payments and monthly statements.',
  icons: { icon: '/favicon.svg' },
};
export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
