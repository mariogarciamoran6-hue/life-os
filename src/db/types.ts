// Modelo de datos de LIFE OS. Todas las entidades viven en IndexedDB (ver db.ts).

export type PillarId =
  | 'vision'
  | 'trabajo'
  | 'finanzas'
  | 'formacion'
  | 'salud'
  | 'personal'
  | 'relaciones'
  | 'experiencias';

export type Priority = 'alta' | 'media' | 'baja';
export type Horizon = 'corto' | 'medio' | 'largo';
export type GoalStatus = 'activo' | 'pausado' | 'completado';

interface Base {
  id: string;
  createdAt: string; // ISO
  updatedAt: string; // ISO
  demo?: boolean; // datos ficticios de prueba (eliminables)
}

export interface GoalHistoryEntry {
  date: string; // ISO
  progress: number;
  note?: string;
}

export interface Goal extends Base {
  title: string;
  description: string;
  pillar: PillarId;
  priority: Priority;
  horizon: Horizon;
  status: GoalStatus;
  startDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD o ''
  /** 'manual' = el usuario indica el %; 'auto' = media de subobjetivos y tareas */
  progressMode: 'manual' | 'auto';
  progress: number; // 0-100 (manual)
  why: string;
  nextActions: string[];
  parentId?: string;
  history: GoalHistoryEntry[];
}

export interface Task extends Base {
  title: string;
  notes: string;
  pillar: PillarId;
  priority: Priority;
  date: string; // YYYY-MM-DD o '' (sin fecha)
  time: string; // HH:mm o ''
  done: boolean;
  doneAt?: string;
  goalId?: string;
  projectId?: string;
  /** fecha (YYYY-MM-DD) en la que la tarea es una de "Mis 3 prioridades" */
  topDate?: string;
}

export interface Habit extends Base {
  name: string;
  pillar: PillarId;
  kind: 'adquirir' | 'eliminar';
  /** días de la semana activos, 0=lunes ... 6=domingo */
  days: number[];
  archived: boolean;
}

export interface HabitLog {
  id: string; // `${habitId}|${date}`
  habitId: string;
  date: string; // YYYY-MM-DD
  done: boolean;
  demo?: boolean;
}

export type EventKind = 'evento' | 'fecha-importante' | 'competicion' | 'plan' | 'entrega';

export interface LifeEvent extends Base {
  title: string;
  date: string; // YYYY-MM-DD
  time: string;
  pillar: PillarId;
  kind: EventKind;
  notes: string;
  yearly: boolean; // se repite cada año (cumpleaños, aniversarios)
}

export type ProjectStatus = 'idea' | 'planificado' | 'en-curso' | 'pausado' | 'completado' | 'descartado';

export interface Milestone {
  id: string;
  title: string;
  date: string;
  done: boolean;
}

export interface Income {
  id: string;
  date: string;
  amount: number;
  note: string;
}

export interface Project extends Base {
  name: string;
  description: string;
  objective: string;
  startDate: string;
  dueDate: string;
  status: ProjectStatus;
  milestones: Milestone[];
  incomes: Income[];
  results: string;
}

export type TxType = 'ingreso' | 'gasto';

export interface Transaction extends Base {
  date: string;
  type: TxType;
  amount: number;
  category: string;
  note: string;
}

export type HoldingKind = 'liquidez' | 'inversion' | 'inmueble' | 'otro' | 'deuda';

export interface Holding extends Base {
  name: string;
  kind: HoldingKind;
  value: number; // valor actual (deudas en positivo)
  invested: number; // capital aportado (para inversiones)
  history: { date: string; value: number }[];
}

export interface SavingsGoal extends Base {
  name: string;
  target: number;
  current: number;
  dueDate: string;
  horizon: Horizon;
}

/** Elemento genérico de colección (libros, viajes, entrenos, reflexiones...). */
export interface Entry extends Base {
  pillar: PillarId;
  kind: string; // clave de CollectionDef
  title: string;
  body: string;
  status: string;
  date: string;
  progress: number;
  number: number;
  number2: number;
  text1: string;
  text2: string;
  url: string;
  image?: string; // data URL comprimida
  parentId?: string;
}

/** Textos libres (Mi visión, día ideal, estilo de vida...). */
export interface Doc {
  id: string;
  content: string;
  updatedAt: string;
  demo?: boolean;
}

export type ReviewType = 'diaria' | 'semanal' | 'mensual';

export interface Review extends Base {
  type: ReviewType;
  period: string; // YYYY-MM-DD | YYYY-Www | YYYY-MM
  answers: Record<string, string>;
  ratings: Partial<Record<PillarId, number>>; // 1-10 (revisión mensual)
}

export interface Setting {
  key: string;
  value: unknown;
}

export interface Snapshot {
  id: string;
  createdAt: string;
  reason: 'auto' | 'antes-de-importar' | 'antes-de-borrar' | 'manual';
  size: number;
  data: string; // JSON de la copia
}
