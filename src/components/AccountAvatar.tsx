import { useQuery } from "@tanstack/react-query";
import { photoQuery } from "@/lib/profile-photo.functions";

export function AccountAvatar({ userId, email }: { userId: string; email: string }) {
  const { data } = useQuery(photoQuery(userId));
  return data ? (
    <img className="size-full rounded-full object-cover" src={data} alt="" />
  ) : (
    <>{email.charAt(0) || "U"}</>
  );
}
