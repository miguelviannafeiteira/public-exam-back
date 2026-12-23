import { Request, Response } from "express";
import { ISubject, Subject } from "../models/Subject";

const COLOR_PALETTE = [
  "#6366f1", // Indigo
  "#10b981", // Emerald
  "#f59e0b", // Amber
  "#ec4899", // Pink
  "#06b6d4", // Cyan
  "#8b5cf6", // Violet
  "#f97316", // Orange
  "#3b82f6", // Blue
];

function computeLiveMetrics(subject: ISubject, nowMs: number) {
  const totalSeconds = subject.durationMinutes * 60;
  let liveDelta = 0;

  if (subject.isRunning && subject.lastStartedAt) {
    liveDelta = Math.max(
      0,
      Math.floor((nowMs - subject.lastStartedAt.getTime()) / 1000)
    );
  }

  const effectiveElapsedSeconds = Math.min(
    totalSeconds,
    subject.elapsedSeconds + liveDelta
  );
  const remainingSeconds = Math.max(0, totalSeconds - effectiveElapsedSeconds);
  const creditedDelta = Math.min(
    Math.max(0, totalSeconds - subject.elapsedSeconds),
    liveDelta
  );

  return {
    totalSeconds,
    effectiveElapsedSeconds,
    remainingSeconds,
    creditedDelta,
  };
}

function serializeSubject(subject: ISubject, nowMs: number) {
  const { totalSeconds, effectiveElapsedSeconds, remainingSeconds, creditedDelta } =
    computeLiveMetrics(subject, nowMs);

  return {
    _id: String(subject._id),
    name: subject.name,
    durationMinutes: subject.durationMinutes,
    elapsedSeconds: subject.elapsedSeconds,
    effectiveElapsedSeconds,
    remainingSeconds,
    totalSeconds,
    isRunning: subject.isRunning,
    lastStartedAt: subject.lastStartedAt ? subject.lastStartedAt.toISOString() : null,
    order: subject.order,
    color: subject.color,
    notes: subject.notes || "",
    completedCycles: subject.completedCycles,
    totalStudiedSeconds: subject.totalStudiedSeconds + creditedDelta,
    createdAt: subject.createdAt,
    updatedAt: subject.updatedAt,
  };
}

async function normalizeOrders(): Promise<ISubject[]> {
  const subjects = await Subject.find().sort({ order: 1, createdAt: 1 });
  const bulkOps = [];

  for (let i = 0; i < subjects.length; i++) {
    if (subjects[i].order !== i) {
      subjects[i].order = i;
      bulkOps.push({
        updateOne: {
          filter: { _id: subjects[i]._id },
          update: { $set: { order: i } },
        },
      });
    }
  }

  if (bulkOps.length > 0) {
    await Subject.bulkWrite(bulkOps);
  }

  return subjects;
}

async function pauseSubjectIfRunning(subject: ISubject, nowMs: number): Promise<void> {
  if (!subject.isRunning) return;

  const { creditedDelta } = computeLiveMetrics(subject, nowMs);
  subject.elapsedSeconds = Math.min(
    subject.durationMinutes * 60,
    subject.elapsedSeconds + creditedDelta
  );
  subject.totalStudiedSeconds += creditedDelta;
  subject.isRunning = false;
  subject.lastStartedAt = null;
  await subject.save();
}

async function buildOrderedPayload() {
  const subjects = await normalizeOrders();
  const nowMs = Date.now();
  return {
    serverTime: new Date(nowMs).toISOString(),
    subjects: subjects.map((s) => serializeSubject(s, nowMs)),
  };
}

export async function listSubjects(_req: Request, res: Response): Promise<void> {
  try {
    const payload = await buildOrderedPayload();
    res.json(payload);
  } catch (error) {
    console.error("Erro ao listar matérias:", error);
    res.status(500).json({ error: "Erro ao listar matérias do ciclo." });
  }
}

export async function createSubject(req: Request, res: Response): Promise<void> {
  try {
    const { name, durationMinutes, color, notes } = req.body;

    if (!name || typeof name !== "string" || !name.trim()) {
      res.status(400).json({ error: "O nome da matéria é obrigatório." });
      return;
    }

    const parsedDuration = Number(durationMinutes);
    if (!Number.isFinite(parsedDuration) || parsedDuration < 1 || parsedDuration > 1440) {
      res.status(400).json({
        error: "A duração deve ser um número entre 1 e 1440 minutos.",
      });
      return;
    }

    const count = await Subject.countDocuments();
    const assignedColor =
      typeof color === "string" && color.trim()
        ? color.trim()
        : COLOR_PALETTE[count % COLOR_PALETTE.length];

    await Subject.create({
      name: name.trim(),
      durationMinutes: Math.round(parsedDuration),
      elapsedSeconds: 0,
      isRunning: false,
      lastStartedAt: null,
      order: count,
      color: assignedColor,
      notes: typeof notes === "string" ? notes : "",
      completedCycles: 0,
      totalStudiedSeconds: 0,
    });

    const payload = await buildOrderedPayload();
    res.status(201).json(payload);
  } catch (error) {
    console.error("Erro ao criar matéria:", error);
    res.status(500).json({ error: "Erro ao criar matéria." });
  }
}

export async function updateSubject(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { name, durationMinutes, color, notes } = req.body;

    const subject = await Subject.findById(id);
    if (!subject) {
      res.status(404).json({ error: "Matéria não encontrada." });
      return;
    }

    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        res.status(400).json({ error: "O nome da matéria não pode ser vazio." });
        return;
      }
      subject.name = name.trim();
    }

    const nowMs = Date.now();

    if (durationMinutes !== undefined) {
      const parsedDuration = Number(durationMinutes);
      if (!Number.isFinite(parsedDuration) || parsedDuration < 1 || parsedDuration > 1440) {
        res.status(400).json({
          error: "A duração deve ser um número entre 1 e 1440 minutos.",
        });
        return;
      }

      const newDurationMinutes = Math.round(parsedDuration);
      const newTotalSeconds = newDurationMinutes * 60;

      // Snapshot progress up to now if currently running before changing total duration
      if (subject.isRunning && subject.lastStartedAt) {
        const { creditedDelta } = computeLiveMetrics(subject, nowMs);
        subject.elapsedSeconds += creditedDelta;
        subject.totalStudiedSeconds += creditedDelta;
        subject.lastStartedAt = new Date(nowMs);
      }

      subject.durationMinutes = newDurationMinutes;
      if (subject.elapsedSeconds >= newTotalSeconds) {
        subject.elapsedSeconds = newTotalSeconds;
        subject.isRunning = false;
        subject.lastStartedAt = null;
      }
    }

    if (typeof color === "string" && color.trim()) {
      subject.color = color.trim();
    }

    if (notes !== undefined) {
      if (typeof notes !== "string") {
        res.status(400).json({ error: "Formato inválido para anotações." });
        return;
      }
      subject.notes = notes;
    }

    await subject.save();
    const payload = await buildOrderedPayload();
    res.json(payload);
  } catch (error) {
    console.error("Erro ao editar matéria:", error);
    res.status(500).json({ error: "Erro ao editar matéria." });
  }
}

export async function deleteSubject(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const deleted = await Subject.findByIdAndDelete(id);

    if (!deleted) {
      res.status(404).json({ error: "Matéria não encontrada." });
      return;
    }

    const payload = await buildOrderedPayload();
    res.json(payload);
  } catch (error) {
    console.error("Erro ao remover matéria:", error);
    res.status(500).json({ error: "Erro ao remover matéria." });
  }
}

export async function startTimer(req: Request, res: Response): Promise<void> {
  try {
    const { subjectId } = req.body || {};
    const subjects = await normalizeOrders();

    if (subjects.length === 0) {
      res.status(400).json({ error: "Adicione pelo menos uma matéria ao ciclo." });
      return;
    }

    const nowMs = Date.now();
    const activeSubject = subjects[0];

    if (subjectId && String(activeSubject._id) !== String(subjectId)) {
      res.status(409).json({
        error: "A matéria ativa do ciclo mudou. Dados sincronizados.",
        ...(await buildOrderedPayload()),
      });
      return;
    }

    // Pause any other subject if inadvertently running
    for (let i = 1; i < subjects.length; i++) {
      if (subjects[i].isRunning) {
        await pauseSubjectIfRunning(subjects[i], nowMs);
      }
    }

    if (!activeSubject.isRunning) {
      activeSubject.isRunning = true;
      activeSubject.lastStartedAt = new Date(nowMs);
      await activeSubject.save();
    }

    const payload = await buildOrderedPayload();
    res.json(payload);
  } catch (error) {
    console.error("Erro ao iniciar cronômetro:", error);
    res.status(500).json({ error: "Erro ao iniciar cronômetro." });
  }
}

export async function pauseTimer(_req: Request, res: Response): Promise<void> {
  try {
    const nowMs = Date.now();
    const runningSubjects = await Subject.find({ isRunning: true });

    for (const subject of runningSubjects) {
      await pauseSubjectIfRunning(subject, nowMs);
    }

    const payload = await buildOrderedPayload();
    res.json(payload);
  } catch (error) {
    console.error("Erro ao pausar cronômetro:", error);
    res.status(500).json({ error: "Erro ao pausar cronômetro." });
  }
}

export async function completeCurrentSubject(req: Request, res: Response): Promise<void> {
  try {
    const { subjectId } = req.body || {};
    const subjects = await normalizeOrders();

    if (subjects.length === 0) {
      res.status(400).json({ error: "Nenhuma matéria no ciclo." });
      return;
    }

    const activeSubject = subjects[0];

    // Idempotency guard: if this subject was already rotated, return latest state cleanly
    if (subjectId && String(activeSubject._id) !== String(subjectId)) {
      const payload = await buildOrderedPayload();
      res.json({ ...payload, alreadyRotated: true });
      return;
    }

    const nowMs = Date.now();
    const { creditedDelta } = computeLiveMetrics(activeSubject, nowMs);

    activeSubject.totalStudiedSeconds += creditedDelta;
    activeSubject.completedCycles += 1;
    activeSubject.elapsedSeconds = 0;
    activeSubject.isRunning = false;
    activeSubject.lastStartedAt = null;
    // Send to end of cycle queue
    activeSubject.order = subjects.length + 10;
    await activeSubject.save();

    const payload = await buildOrderedPayload();
    res.json({
      ...payload,
      rotatedSubjectName: activeSubject.name,
    });
  } catch (error) {
    console.error("Erro ao concluir matéria no ciclo:", error);
    res.status(500).json({ error: "Erro ao avançar ciclo." });
  }
}

export async function resetCurrentTimer(_req: Request, res: Response): Promise<void> {
  try {
    const subjects = await normalizeOrders();
    if (subjects.length === 0) {
      res.status(400).json({ error: "Nenhuma matéria no ciclo." });
      return;
    }

    const activeSubject = subjects[0];
    const nowMs = Date.now();
    if (activeSubject.isRunning) {
      const { creditedDelta } = computeLiveMetrics(activeSubject, nowMs);
      activeSubject.totalStudiedSeconds += creditedDelta;
    }

    activeSubject.elapsedSeconds = 0;
    activeSubject.isRunning = false;
    activeSubject.lastStartedAt = null;
    await activeSubject.save();

    const payload = await buildOrderedPayload();
    res.json(payload);
  } catch (error) {
    console.error("Erro ao zerar tempo da rodada:", error);
    res.status(500).json({ error: "Erro ao reiniciar tempo da matéria." });
  }
}

export async function moveSubject(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { direction } = req.body as { direction?: "up" | "down" | "top" };

    if (!direction || !["up", "down", "top"].includes(direction)) {
      res.status(400).json({ error: "Direção inválida. Use 'up', 'down' ou 'top'." });
      return;
    }

    const subjects = await normalizeOrders();
    const index = subjects.findIndex((s) => String(s._id) === String(id));

    if (index === -1) {
      res.status(404).json({ error: "Matéria não encontrada." });
      return;
    }

    const nowMs = Date.now();
    let targetIndex = index;
    if (direction === "up" && index > 0) targetIndex = index - 1;
    if (direction === "down" && index < subjects.length - 1) targetIndex = index + 1;
    if (direction === "top") targetIndex = 0;

    if (targetIndex !== index) {
      // If the active running subject at position 0 is being displaced, pause and save its progress!
      if ((index === 0 || targetIndex === 0) && subjects[0].isRunning) {
        await pauseSubjectIfRunning(subjects[0], nowMs);
      }

      const [moved] = subjects.splice(index, 1);
      subjects.splice(targetIndex, 0, moved);

      const bulkOps = subjects.map((subj, idx) => ({
        updateOne: {
          filter: { _id: subj._id },
          update: { $set: { order: idx } },
        },
      }));

      await Subject.bulkWrite(bulkOps);
    }

    const payload = await buildOrderedPayload();
    res.json(payload);
  } catch (error) {
    console.error("Erro ao reordenar matéria:", error);
    res.status(500).json({ error: "Erro ao reordenar matéria no ciclo." });
  }
}

export async function reorderSubjects(req: Request, res: Response): Promise<void> {
  try {
    const { orderedIds } = req.body as { orderedIds?: string[] };

    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      res.status(400).json({ error: "Informe a lista orderedIds para reordenar." });
      return;
    }

    const subjects = await normalizeOrders();
    if (subjects.length === 0) {
      const payload = await buildOrderedPayload();
      res.json(payload);
      return;
    }

    const nowMs = Date.now();
    const subjectMap = new Map<string, ISubject>();
    for (const subj of subjects) {
      subjectMap.set(String(subj._id), subj);
    }

    const reordered: ISubject[] = [];
    const seen = new Set<string>();

    for (const rawId of orderedIds) {
      const id = String(rawId);
      const found = subjectMap.get(id);
      if (found && !seen.has(id)) {
        reordered.push(found);
        seen.add(id);
      }
    }

    // Append any subjects not included in orderedIds so nothing is ever lost
    for (const subj of subjects) {
      const id = String(subj._id);
      if (!seen.has(id)) {
        reordered.push(subj);
        seen.add(id);
      }
    }

    // If the top active subject changed while running, pause it safely to save progress
    const previousTop = subjects[0];
    const newTop = reordered[0];
    if (
      previousTop &&
      newTop &&
      String(previousTop._id) !== String(newTop._id) &&
      previousTop.isRunning
    ) {
      await pauseSubjectIfRunning(previousTop, nowMs);
    }

    const bulkOps = reordered.map((subj, idx) => ({
      updateOne: {
        filter: { _id: subj._id },
        update: { $set: { order: idx } },
      },
    }));

    if (bulkOps.length > 0) {
      await Subject.bulkWrite(bulkOps);
    }

    const payload = await buildOrderedPayload();
    res.json(payload);
  } catch (error) {
    console.error("Erro ao reordenar lista via drag and drop:", error);
    res.status(500).json({ error: "Erro ao salvar nova ordem do ciclo." });
  }
}
