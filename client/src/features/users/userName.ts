import type { User } from './types';

export const fullName = ({ firstName, lastName }: User): string =>
  `${firstName} ${lastName}`;
