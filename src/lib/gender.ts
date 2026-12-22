const MALE = ["l", "lk", "laki", "laki-laki", "laki laki", "pria", "putra", "ikhwan", "male", "m"];
const FEMALE = ["p", "pr", "perempuan", "wanita", "putri", "akhwat", "female", "f"];

export type GenderCode = "L" | "P" | "";

/** String kosong berarti jenis kelamin memang belum diisi, jangan ditebak. */
export function genderCode(value?: string): GenderCode {
  const normalized = value?.trim().toLowerCase() ?? "";
  if (MALE.includes(normalized)) return "L";
  if (FEMALE.includes(normalized)) return "P";
  return "";
}
