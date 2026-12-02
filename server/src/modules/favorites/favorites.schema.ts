import { z } from 'zod';
import { pageQuery } from '../admin/admin.schema.js';

// Entrada de la API de favoritos. Los parámetros de ruta son los de cada módulo (comicParams, illustrationParams y
// authorParams).

// GET /api/me/favorites/*
export const favoritesQuery = z.object({ page: pageQuery });
export type FavoritesQuery = z.infer<typeof favoritesQuery>;
