import type { Metadata } from 'next';
import { AboutContent } from '../_components/about-content';

export const metadata: Metadata = {
  title: 'Our story — Zagafy',
  description: 'A letter to authors about the writing desk, keeping a story together and protecting a writer’s voice.',
};

export default function AboutPage() {
  return <AboutContent />;
}
