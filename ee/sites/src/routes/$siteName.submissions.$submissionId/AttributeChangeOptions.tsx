import { ui } from '@curvenote/scms-core';
import type { AttributeChangeOption } from './AttributeChangeDialog.utils.js';
import { RadioGroup, RadioGroupItem } from '@curvenote/design/radio-group';

type AttributeChangeOptionsProps = {
  options: AttributeChangeOption[];
  currentId: string;
  selectedId: string;
  onSelect: (id: string) => void;
  disabled: boolean;
};

export function AttributeChangeOptions({
  options,
  currentId,
  selectedId,
  onSelect,
  disabled,
}: AttributeChangeOptionsProps) {
  const selectedOption = options.find((option) => option.id === selectedId);
  return (
    <>
      <RadioGroup
        value={selectedId}
        onValueChange={onSelect}
        className="grid gap-2"
        disabled={disabled}
      >
        {options.map((option) => {
          const optionId = `attribute-change-${option.id}`;
          return (
            <div key={option.id} className="flex items-start gap-2">
              <RadioGroupItem
                value={option.id}
                id={optionId}
                className="mt-0.5"
                disabled={disabled}
              />
              <label
                htmlFor={optionId}
                className="min-w-0 flex-1 cursor-pointer text-sm leading-snug"
              >
                {option.label}
                {option.id === currentId && (
                  <ui.Badge variant="secondary" className="ml-2">
                    Current
                  </ui.Badge>
                )}
              </label>
              {option.badge && <ui.Badge variant="orange">{option.badge}</ui.Badge>}
            </div>
          );
        })}
      </RadioGroup>
      {selectedId !== currentId && selectedOption?.notice && (
        <ui.SimpleAlert type="info" message={selectedOption.notice} size="compact" />
      )}
    </>
  );
}
