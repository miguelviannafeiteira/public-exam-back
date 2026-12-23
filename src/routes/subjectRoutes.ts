import { Router } from "express";
import {
  completeCurrentSubject,
  createSubject,
  deleteSubject,
  listSubjects,
  moveSubject,
  pauseTimer,
  reorderSubjects,
  resetCurrentTimer,
  startTimer,
  updateSubject,
} from "../controllers/subjectController";

const router = Router();

router.get("/", listSubjects);
router.post("/", createSubject);

router.post("/timer/start", startTimer);
router.post("/timer/pause", pauseTimer);
router.post("/timer/complete", completeCurrentSubject);
router.post("/timer/reset", resetCurrentTimer);

router.put("/reorder", reorderSubjects);

router.put("/:id", updateSubject);
router.delete("/:id", deleteSubject);
router.post("/:id/move", moveSubject);

export default router;
