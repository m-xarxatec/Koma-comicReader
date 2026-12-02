import { api } from './api.js';

// Sesión: todas las peticiones pasan por api.ts. El JWT viaja en una cookie httpOnly que JavaScript no ve;
// el estado de la sesión se consulta siempre con GET /api/me.

// Duplicado explícito del contrato (UserDto en server/src/modules/users/users.service.ts).
export interface UserDto {
  id: number;
  email: string;
  displayName: string;
  role: 'user' | 'admin';
  isAuthor: boolean;
  isPremium: boolean;
  premiumUntil: string | null;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput extends LoginInput {
  displayName: string;
}

export const getMe = () => api.get<{ user: UserDto | null }>('/api/me');
export const login = (input: LoginInput) => api.post<{ user: UserDto }>('/api/auth/login', input);
// Solo los campos del contrato, aunque `input` traiga más (p. ej. "Repite la contraseña", que no sale del cliente).
export const register = ({ email, password, displayName }: RegisterInput) =>
  api.post<{ user: UserDto }>('/api/auth/register', { email, password, displayName });
export const logout = () => api.post<void>('/api/auth/logout');

// Perfil (CU-23, contrato del bloque 3). Cambiar la contraseña trae la cookie nueva en la respuesta (RN-15).
// Perfil ampliado (2-dic): ProfileDto de users.service.ts. avatarUrl es una URL firmada; '' en una red la borra.
export interface ProfileDto {
  avatarUrl: string | null;
  about: string | null;
  website: string | null;
  instagram: string | null;
  x: string | null;
  youtube: string | null;
  tiktok: string | null;
}
export type ProfileInput = { displayName: string } & Partial<Record<'about' | 'website' | 'instagram' | 'x' | 'youtube' | 'tiktok', string>>;

export const getProfile = () => api.get<{ profile: ProfileDto }>('/api/me/profile');
export const updateProfile = (input: ProfileInput) => api.patch<{ user: UserDto; profile: ProfileDto }>('/api/me', input);
export function uploadAvatar(image: File) {
  const form = new FormData();
  form.append('image', image);
  return api.put<{ profile: ProfileDto }>('/api/me/avatar', form);
}
export const deleteAvatar = () => api.delete<{ profile: ProfileDto }>('/api/me/avatar');
export const changePassword = (currentPassword: string, newPassword: string) =>
  api.post<{ user: UserDto }>('/api/auth/password', { currentPassword, newPassword });
