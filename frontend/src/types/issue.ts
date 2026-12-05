import type { User } from './auth';

export type IssueType = 'Story' | 'Bug' | 'Task' | 'Epic' | 'Sub-task' | 'EPIC' | 'TASK' | 'BUG' | 'STORY' | 'SUB_TASK';
export type IssueStatus = 'To Do' | 'In Progress' | 'Pending Approval' | 'Done';
export type Priority = 'Critical' | 'High' | 'Medium' | 'Low' | 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'HIGHEST' | 'LOWEST';

export interface SubTask {
  id: string;
  key: string;
  summary: string;
  type?: IssueType;
  priority?: Priority;
  status: IssueStatus;
  statusCategory?: string;
  assignee?: User;
  dueDate?: string;
}

/**
 * Tep dinh kem cua cong viec.
 * Backend tra ve mang OBJECT (AttachmentResponse), khong phai mang chuoi.
 * Giu kieu string de tuong thich nguoc voi du lieu cu / mock.
 */
export interface IssueAttachment {
  id: string | number;
  fileName: string;
  fileUrl?: string;
  fileSize?: number;
  contentType?: string;
  uploadedBy?: {
    id: string | number;
    name?: string;
    fullName?: string;
    email?: string;
  };
  createdAt?: string;
}

export interface LinkedIssue {
  id: string;
  key: string;
  summary: string;
  relation: 'blocks' | 'is blocked by' | 'relates to' | 'duplicates';
}

export interface Comment {
  id: string;
  author: User;
  content: string;
  createdAt: string;
  type: 'comment' | 'log-work' | 'status-change' | 'assignment';
  loggedTime?: string;
  /** Thời điểm sửa gần nhất; null/undefined nghĩa là chưa từng sửa */
  updatedAt?: string | null;
  /** Danh sách id người được @mention trong bình luận */
  mentionedUserIds?: string[];
}

export interface Worklog {
  id: string;
  author: User;
  timeSpent: string;
  timeSpentMinutes: number;
  date: string;
  comment?: string;
  createdAt: string;
}

export interface Issue {
  id: string;
  key: string;
  summary: string;
  description: string;
  type: IssueType;
  status: IssueStatus;
  statusCategory?: string;
  priority: Priority;
  assignee?: User;
  reporter: User;
  labels: string[];
  estimates?: string;
  dueDate?: string;
  environment?: string;
  resolution?: string;
  attachments: Array<IssueAttachment | string>;
  subtasks: SubTask[];
  linkedIssues: LinkedIssue[];
  comments: Comment[];
  projectId: string;
  projectKey?: string;
  projectName?: string;
  epicLink?: string;
  epicId?: number | string;
  parentId?: number | string;
  parentKey?: string;
  customFields?: CustomFieldValue[];
  createdAt: string;
  updatedAt: string;
  version?: number;
  isWatching?: boolean;
}

export type CustomFieldType = 'TEXT' | 'NUMBER' | 'DATE' | 'DROPDOWN' | 'CHECKBOX';

export interface CustomField {
  id: number;
  projectId: number;
  name: string;
  fieldKey: string;
  type: CustomFieldType;
  required: boolean;
  options?: string;
  defaultValue?: string;
  description?: string;
  position?: number;
}

export interface CustomFieldValue {
  id?: number;
  fieldId?: number;
  fieldKey: string;
  name?: string;
  fieldName?: string;
  type: CustomFieldType;
  required?: boolean;
  options?: string;
  value?: string;
}

export type QuickFilter = 'MY_OPEN' | 'WATCHING' | 'my-issues' | 'recently-updated' | 'reported-by-me' | 'critical' | string;

export interface IssueStatusHistoryItem {
  id: number | string;
  fromStatus: string | null;
  toStatus: string;
  changedBy?: {
    id: string;
    fullName?: string;
    name?: string;
    email?: string;
    avatarUrl?: string;
    initials?: string;
  };
  comment?: string | null;
  changedAt: string;
}

