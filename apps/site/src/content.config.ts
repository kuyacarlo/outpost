import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

// Docs pages: one MDX file per sidebar item, grouped by `group`, ordered by `order`.
const docs = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/docs' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    group: z.enum(['Getting started', 'Guides', 'Reference']),
    order: z.number(),
  }),
});

export const collections = { docs };
