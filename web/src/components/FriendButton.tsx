import { Check, Clock, UserCheck, UserPlus } from "lucide-react";
import { useFriendAction } from "../hooks/queries";
import { errorMessage, type Relation } from "../lib/api";
import { Spinner } from "./ui";

/** Add / pending / accept / friends button for another user. */
export function FriendButton({ username, relation, compact }: { username: string; relation: Relation; compact?: boolean }) {
  const action = useFriendAction();
  const size = compact ? "h-8 px-3 text-xs" : "";
  if (relation.status === "self") return null;
  if (relation.status === "friends") return <span className={`btn bg-easy-soft text-easy ${size}`}><UserCheck className="size-4" /> Friends</span>;
  if (relation.status === "outgoing") {
    return (
      <button className={`btn-secondary ${size}`} onClick={() => action.mutate({ kind: "remove", id: relation.requestId! })} disabled={action.isPending} title="Cancel request">
        {action.isPending ? <Spinner /> : <Clock className="size-4" />} Requested
      </button>
    );
  }
  if (relation.status === "incoming") {
    return (
      <button className={`btn-primary ${size}`} onClick={() => action.mutate({ kind: "accept", requestId: relation.requestId! })} disabled={action.isPending}>
        {action.isPending ? <Spinner /> : <Check className="size-4" />} Accept request
      </button>
    );
  }
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button className={`btn-primary ${size}`} onClick={() => action.mutate({ kind: "request", username })} disabled={action.isPending}>
        {action.isPending ? <Spinner /> : <UserPlus className="size-4" />} Add friend
      </button>
      {action.error && <span className="text-[11px] text-hard">{errorMessage(action.error)}</span>}
    </span>
  );
}
