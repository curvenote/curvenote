import { Save, X } from 'lucide-react';
import { ui } from '@curvenote/scms-core';
import { Input } from '@curvenote/design/input';
import { Label } from '@curvenote/design/label';
import { Spinner } from '@curvenote/design/spinner';
import { Textarea } from '@curvenote/design/textarea';

interface RoleListEditFormProps {
  role: {
    id: string;
    name: string;
    title: string;
    description: string;
    scopes: string[];
  };
  editData: {
    title: string;
    description: string;
    scopes: string;
  };
  onDataChange: (data: { title: string; description: string; scopes: string }) => void;
  onSave: () => void;
  onCancel: () => void;
  isUpdating: boolean;
}

export function RoleListEditForm({
  role,
  editData,
  onDataChange,
  onSave,
  onCancel,
  isUpdating,
}: RoleListEditFormProps) {
  return (
    <div className="w-full space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold">Edit Role</h3>
        <div className="flex gap-2">
          <ui.Button variant="outline" size="sm" onClick={onCancel} disabled={isUpdating}>
            <X className="w-4 h-4 mr-2" />
            Cancel
          </ui.Button>
          <ui.Button size="sm" onClick={onSave} disabled={isUpdating}>
            {isUpdating && <Spinner data-icon="inline-start" />}
            <Save className="w-4 h-4 mr-2" />
            Save
          </ui.Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <Label htmlFor={`edit-name-${role.id}`}>Name</Label>
          <Input id={`edit-name-${role.id}`} value={role.name} disabled className="mt-1 bg-muted" />
          <p className="mt-1 text-sm text-muted-foreground">Name cannot be changed</p>
        </div>

        <div>
          <Label htmlFor={`edit-title-${role.id}`}>Title</Label>
          <Input
            id={`edit-title-${role.id}`}
            value={editData.title}
            onChange={(e) => onDataChange({ ...editData, title: e.target.value })}
            disabled={isUpdating}
            className="mt-1"
          />
        </div>
      </div>

      <div>
        <Label htmlFor={`edit-description-${role.id}`}>Description</Label>
        <Textarea
          id={`edit-description-${role.id}`}
          value={editData.description}
          onChange={(e) => onDataChange({ ...editData, description: e.target.value })}
          disabled={isUpdating}
          className="mt-1"
          rows={3}
        />
      </div>

      <div>
        <Label htmlFor={`edit-scopes-${role.id}`}>Scopes *</Label>
        <Textarea
          id={`edit-scopes-${role.id}`}
          value={editData.scopes}
          onChange={(e) => onDataChange({ ...editData, scopes: e.target.value })}
          disabled={isUpdating}
          className="mt-1"
          placeholder="app:works:export, app:platform:admin"
          rows={3}
          required
        />
        <p className="mt-1 text-sm text-muted-foreground">
          Comma-separated list of scopes (e.g., app:works:export, app:platform:admin)
        </p>
      </div>
    </div>
  );
}
