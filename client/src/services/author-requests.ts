import { api } from './api.js';

// Solicitud para ser autor (2-dic). Las páginas de muestra llegan con URL firmada.
export interface AuthorRequestDto {
  id: number;
  artistName: string;
  motivation: string;
  portfolioUrl: string | null;
  comicTitle: string;
  synopsis: string;
  genre: { slug: string; name: string };
  samples: { url: string }[];
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface AdminAuthorRequestDto extends AuthorRequestDto {
  user: { id: number; displayName: string; email: string };
}

export const getOwnAuthorRequest = () => api.get<{ request: AuthorRequestDto | null }>('/api/me/author-request');
export const sendAuthorRequest = (form: FormData) => api.post<{ request: AuthorRequestDto }>('/api/me/author-request', form);
export const listAuthorRequests = () => api.get<{ requests: AdminAuthorRequestDto[] }>('/api/admin/author-requests');
export const approveAuthorRequest = (id: number) => api.post<void>(`/api/admin/author-requests/${id}/approve`);
export const rejectAuthorRequest = (id: number, reason: string) => api.post<void>(`/api/admin/author-requests/${id}/reject`, { reason });
