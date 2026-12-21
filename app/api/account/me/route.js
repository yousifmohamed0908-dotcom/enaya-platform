import { NextResponse } from 'next/server';
import { requireActiveUser } from '../../../../lib/admin-api';
export async function GET(req){const {me,error}=await requireActiveUser(req);if(error)return error;return NextResponse.json({username:me.username,role:me.role,canManageUsers:['owner','admin','supervisor'].includes(me.role)});}
