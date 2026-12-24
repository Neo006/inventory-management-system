import { Request, Response } from 'express';
import type {
  CreateUserInput,
  ListUsersQuery,
  ResetUserPasswordInput,
  UpdateUserInput,
  UpdateUserRoleInput,
  UpdateUserStatusInput,
  UserParams,
} from './users.schema';
import {
  createUserService,
  getUserByIdService,
  getUsersService,
  resetUserPasswordService,
  updateUserRoleService,
  updateUserService,
  updateUserStatusService,
} from './users.service';

function actorId(req: Request): string {
  if (!req.user) throw new Error('Route is missing the authenticate middleware');
  return req.user.id;
}

const userId = (res: Response): string => (res.locals['params'] as UserParams).id;

export async function getUsersController(_req: Request, res: Response): Promise<void> {
  const data = await getUsersService(res.locals['query'] as ListUsersQuery);
  res.json({ success: true, data });
}

export async function getUserByIdController(_req: Request, res: Response): Promise<void> {
  const data = await getUserByIdService(userId(res));
  res.json({ success: true, data });
}

export async function createUserController(req: Request, res: Response): Promise<void> {
  const data = await createUserService(actorId(req), req.body as CreateUserInput);
  res.status(201).json({ success: true, data });
}

export async function updateUserController(req: Request, res: Response): Promise<void> {
  const data = await updateUserService(
    actorId(req),
    userId(res),
    req.body as UpdateUserInput,
  );
  res.json({ success: true, data });
}

export async function updateUserRoleController(req: Request, res: Response): Promise<void> {
  const { role } = req.body as UpdateUserRoleInput;
  const data = await updateUserRoleService(actorId(req), userId(res), role);
  res.json({ success: true, data });
}

export async function updateUserStatusController(req: Request, res: Response): Promise<void> {
  const { status } = req.body as UpdateUserStatusInput;
  const data = await updateUserStatusService(actorId(req), userId(res), status);
  res.json({ success: true, data });
}

export async function resetUserPasswordController(req: Request, res: Response): Promise<void> {
  const { password } = req.body as ResetUserPasswordInput;
  const data = await resetUserPasswordService(actorId(req), userId(res), password);
  res.json({ success: true, data });
}
