import type { Metadata } from 'next';
import { BlogContent } from '../_components/blog-content';

export const metadata: Metadata = {
  title: 'The writing journal — Zagafy',
  description: 'Short exercises in setting, character and voice for your next writing session.',
};

export default function BlogPage() {
  return <BlogContent />;
}
