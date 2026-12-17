'use client';

import { ReadingRoom } from '@/components/assistant/reading-room';
import { useStory } from '@/lib/store';

export default function AssistantPage() {
  const { projectId } = useStory();
  return <ReadingRoom key={projectId}/>;
}
