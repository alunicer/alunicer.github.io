import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const plants = defineCollection({
  loader: glob({ pattern: '*/*/index.md', base: './src/content' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
  }),
});

export const collections = { plants };