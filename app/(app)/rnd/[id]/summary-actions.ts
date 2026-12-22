'use server';

import { summarizeSavedCard } from '@/lib/rnd/summarize';

export async function summarizeCard(cardId: string) { return summarizeSavedCard(cardId); }
