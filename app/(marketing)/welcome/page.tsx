import type { Metadata } from 'next';
import { Welcome } from '../_components/welcome';

export const metadata: Metadata = {
  title: 'Zagafy — A writing desk for novelists',
  description: 'Write a novel, keep its world close and prepare a print or ebook edition. Explore a sample chapter and start your own book for free.',
  alternates: { canonical: '/welcome' },
};

export default function WelcomePage() {
  return <Welcome/>;
}
