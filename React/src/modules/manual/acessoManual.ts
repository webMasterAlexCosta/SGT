import type { AuthenticatedUser } from '../../contracts/auth';
import type { PerfilAcesso } from '../../contracts/java';
import { perfilDaAutoridade } from '../../core/security/roles';

export const ROTA_MANUAL = '/manual';

export function perfilDoManual(usuario: AuthenticatedUser | null): PerfilAcesso | null {
  if (!usuario) return null;
  const perfil = perfilDaAutoridade(usuario.autoridade);
  return perfil === usuario.perfil ? perfil : null;
}
