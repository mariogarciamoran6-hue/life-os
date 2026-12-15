import {
  Briefcase,
  Compass,
  GraduationCap,
  HeartPulse,
  Plane,
  Sprout,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { PillarId } from '../db/types';

export interface PillarDef {
  id: PillarId;
  name: string;
  short: string;
  icon: LucideIcon;
  color: string; // color de identificación (sobrio)
  description: string;
}

export const PILLARS: PillarDef[] = [
  { id: 'vision', name: 'Visión de vida', short: 'Visión', icon: Compass, color: '#60a5fa', description: 'Quién quieres ser y qué vida quieres construir.' },
  { id: 'trabajo', name: 'Trabajo y negocios', short: 'Trabajo', icon: Briefcase, color: '#818cf8', description: 'Proyectos, ideas, carrera y resultados.' },
  { id: 'finanzas', name: 'Finanzas', short: 'Finanzas', icon: Wallet, color: '#34d399', description: 'Ingresos, gastos, ahorro y patrimonio.' },
  { id: 'formacion', name: 'Formación', short: 'Formación', icon: GraduationCap, color: '#fbbf24', description: 'Estudios, cursos, libros y habilidades.' },
  { id: 'salud', name: 'Salud y deporte', short: 'Salud', icon: HeartPulse, color: '#f87171', description: 'Entrenamientos, marcas, descanso y bienestar.' },
  { id: 'personal', name: 'Desarrollo personal', short: 'Personal', icon: Sprout, color: '#a78bfa', description: 'Hábitos, reflexiones, retos y disciplina.' },
  { id: 'relaciones', name: 'Relaciones y vida social', short: 'Relaciones', icon: Users, color: '#f472b6', description: 'Familia, amistades y tiempo de calidad.' },
  { id: 'experiencias', name: 'Experiencias y estilo de vida', short: 'Experiencias', icon: Plane, color: '#22d3ee', description: 'Viajes, sueños, vivienda y la vida que quieres disfrutar.' },
];

export const PILLAR_MAP = Object.fromEntries(PILLARS.map((p) => [p.id, p])) as Record<PillarId, PillarDef>;

export const PRIORITY_LABEL = { alta: 'Alta', media: 'Media', baja: 'Baja' } as const;
export const PRIORITY_COLOR = { alta: '#f87171', media: '#fbbf24', baja: '#7a8499' } as const;
export const HORIZON_LABEL = { corto: 'Corto plazo', medio: 'Medio plazo', largo: 'Largo plazo' } as const;
export const GOAL_STATUS_LABEL = { activo: 'Activo', pausado: 'Pausado', completado: 'Completado' } as const;
