import { NextResponse } from 'next/server';

export function ok(data, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

export function err(message, status = 400, code = null) {
  return NextResponse.json({ success: false, message, code }, { status });
}

export function withAuth(handler, roles = []) {
  return async (request, context) => {
    try {
      const { requireAuth } = await import('@/lib/auth');
      const user = await requireAuth(request, roles);
      return handler(request, context, user);
    } catch (e) {
      if (e.message === 'Insufficient permissions')
        return err('Forbidden', 403);
      return err('Unauthorized', 401);
    }
  };
}
