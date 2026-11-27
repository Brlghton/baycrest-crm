import { CHIP, type Chip } from "@/lib/colors";
import type { ContractStage } from "@/lib/contracts";

export const STAGE_CHIP: Record<ContractStage, Chip> = {
  draft: CHIP.gray,
  awaiting_baycrest: CHIP.amber,
  sent_to_firm: CHIP.blue,
  firm_opened: CHIP.purple,
  signed: CHIP.green,
  declined: CHIP.red,
  expired: CHIP.gray,
  archived: CHIP.gray,
};
