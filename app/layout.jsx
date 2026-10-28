import './globals.css';
import './print.css'

export const metadata = {
  title: 'Novabridge POS',
  description: 'ZIMRA Fiscalisation Point of Sale System',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
