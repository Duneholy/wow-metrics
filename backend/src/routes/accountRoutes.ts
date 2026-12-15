import { Router } from 'express';
import { z } from 'zod';
import { getUserId } from '../middlewares/auth.js';
import { prisma } from '../prisma.js';

export const accountRoutes = Router();
const avatarHeader = 'data:image/jpeg;base64,';
const avatar = z.string().max(95_000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/).refine((value) => {
  const bytes = Buffer.from(value.slice(avatarHeader.length), 'base64');
  return bytes.length > 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    && bytes[bytes.length - 2] === 255 && bytes[bytes.length - 1] === 217;
});
const phoneNumber = z.string().trim().max(32).regex(/^\+?[\d ().-]+$/).refine((value) => /^\d{7,15}$/.test(value.replace(/\D/g, '')));
const profileSchema = z.object({
  nickname: z.string().trim().max(40).transform((value) => value || null).optional(),
  avatarDataUrl: avatar.nullable().optional(),
  phoneNumber: phoneNumber.nullable().optional(),
  email: z.string().trim().max(254).pipe(z.email()).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0);

accountRoutes.patch('/profile', async (req, res) => {
  const result = profileSchema.safeParse(req.body);
  if (!result.success) {
    const field = result.error.issues[0]?.path[0];
    const messages = {
      nickname: 'Use a nickname of up to 40 characters.',
      avatarDataUrl: 'Choose a supported profile image.',
      phoneNumber: 'Enter a phone number with 7 to 15 digits.',
      email: 'Enter a valid email address.',
    } as const;
    res.status(400).json({ error: typeof field === 'string' && Object.hasOwn(messages, field)
      ? messages[field as keyof typeof messages] : 'No valid profile changes were provided.' });
    return;
  }
  const profile = await prisma.user.update({
    where: { id: getUserId(req) }, data: result.data,
    select: { login: true, nickname: true, avatarDataUrl: true, phoneNumber: true, email: true },
  });
  res.json(profile);
});

const cursorSchema = z.string().max(160).optional();
accountRoutes.get('/history', async (req, res) => {
  const result = cursorSchema.safeParse(req.query.cursor);
  if (!result.success) {
    res.status(400).json({ error: 'Invalid history cursor.' });
    return;
  }
  const userId = getUserId(req);
  const cursor = result.data ? await prisma.assetEvent.findFirst({ where: { id: result.data, userId } }) : null;
  if (result.data && !cursor) {
    res.status(400).json({ error: 'Invalid history cursor.' });
    return;
  }
  const pageSize = 50;
  const rows = await prisma.assetEvent.findMany({
    where: { userId, ...(cursor && { OR: [
      { occurredAt: { lt: cursor.occurredAt } },
      { occurredAt: cursor.occurredAt, id: { lt: cursor.id } },
    ] }) },
    orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    take: pageSize + 1,
    select: { id: true, assetId: true, assetName: true, kind: true, occurredAt: true, transactionType: true, quantity: true, amountRub: true, details: true },
  });
  const items = rows.slice(0, pageSize);
  res.json({ items, nextCursor: rows.length > pageSize ? items[items.length - 1].id : null });
});
