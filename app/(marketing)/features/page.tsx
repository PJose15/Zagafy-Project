import type { Metadata } from 'next';
import { FeaturesContent } from '../_components/features-content';

export const metadata: Metadata = {
  title: 'Features — Zagafy',
  description: 'Follow a sample chapter through the writing desk, Story Index, assistant, versions and publishing.',
};

export default function FeaturesPage() {
  return <FeaturesContent />;
}
