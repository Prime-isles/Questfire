import fs from 'node:fs';
import path from 'node:path';
import type { Quest } from '../../src/lib/quest-arena.js';
import { deploymentPaths } from './env.js';

function ensureStore() {
  fs.mkdirSync(path.dirname(deploymentPaths.quests), { recursive: true });
  if (!fs.existsSync(deploymentPaths.quests)) {
    fs.writeFileSync(deploymentPaths.quests, '[]');
  }
}

export function readPublishedQuests() {
  ensureStore();
  return JSON.parse(fs.readFileSync(deploymentPaths.quests, 'utf8')) as Quest[];
}

export function writePublishedQuests(quests: Quest[]) {
  ensureStore();
  fs.writeFileSync(deploymentPaths.quests, JSON.stringify(quests, null, 2));
}

export function upsertPublishedQuest(quest: Quest) {
  const quests = readPublishedQuests();
  const nextQuests = quests.some((existing) => existing.id === quest.id)
    ? quests.map((existing) => (existing.id === quest.id ? quest : existing))
    : [...quests, quest];
  writePublishedQuests(nextQuests);
}

export function updatePublishedQuest(questId: string, updater: (quest: Quest) => Quest) {
  const quests = readPublishedQuests();
  const nextQuests = quests.map((quest) => (quest.id === questId ? updater(quest) : quest));
  writePublishedQuests(nextQuests);
  return nextQuests.find((quest) => quest.id === questId) ?? null;
}
