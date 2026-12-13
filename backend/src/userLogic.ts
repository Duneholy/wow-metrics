import type { User } from "@prisma/client";

export function stripUserPassword({ password: _password, ...user }: User) {
  return user;
}
