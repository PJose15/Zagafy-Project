'use client';

import { useSearchParams } from 'next/navigation';
import { StoryIndex } from '@/components/story/story-index';
import { useStory } from '@/lib/store';

export default function StoryPage() {
  const params = useSearchParams();
  const { projectId } = useStory();
  return <StoryIndex key={projectId + ':' + params.toString()} section={params.get('section')} initialKey={params.get('entry')} />;
}
