import { useNavLinkProvider } from '@curvenote/render-base';
import classNames from 'classnames';
import { ChevronRightIcon, CheckIcon } from '@heroicons/react/24/outline';
import React from 'react';

export function CheckLink({
  to,
  children,
  complete = 0,
}: {
  to: string;
  children: React.ReactNode;
  complete?: number;
}) {
  const NavLink = useNavLinkProvider();
  return (
    <NavLink
      className={({ isActive }) =>
        classNames('-my-px border block hover:bg-muted group', {
          'bg-muted/50 shadow-inner': isActive,
        })
      }
      to={to}
    >
      <div className="p-3 flex flex-row gap-3 border-l-2 border-l-transparent group-hover:border-l-muted-foreground group-aria-[current=page]:border-l-primary">
        <div className="self-center flex-none">
          {/* <svg
            width="30"
            height="30"
            viewBox="0 0 100 100"
            version="1.1"
            xmlns="http://www.w3.org/2000/svg"
          >
            <circle
              r="44"
              cx="50"
              cy="50"
              fill="transparent"
              stroke-dasharray={Math.PI * 2 * 44}
              stroke-dashoffset="0"
              strokeWidth="8"
              stroke="#DDD"
            ></circle>
            <circle
              id="bar"
              r="44"
              cx="50"
              cy="50"
              fill="transparent"
              transform="rotate(-90 50 50)"
              stroke-dasharray={Math.PI * 2 * 44}
              stroke-dashoffset={(Math.PI * 2 * 44 * (100 - complete)) / 100}
              strokeWidth="8"
              stroke="#4CA155"
            ></circle>
          </svg> */}
          <div
            className={classNames(
              'w-[2rem] h-[2rem] rounded-full text-white flex overflow-hidden relative',
              {
                'bg-green-600': complete === 100,
                'border-2 border-green-600': complete > 0 && complete < 100,
                'border-2 border-dashed border-muted-foreground': complete === 0,
                'border-2 bg-red-300 border-red-700': complete < 0,
              },
            )}
          >
            {complete > 0 && complete < 100 && (
              <div
                className="absolute left-0 w-full h-[150%] transition-transform bg-green-600 group-hover:-translate-y-0.5"
                style={{ top: `${100 - complete}%` }}
              />
            )}
            {complete === 100 && <CheckIcon width="1rem" className="self-center m-auto" />}
          </div>
        </div>
        <div className="self-center grow text-foreground">{children}</div>
        <div className="self-center flex-none select-none opacity-0 group-hover:opacity-50 group-aria-[current=page]:opacity-100">
          <ChevronRightIcon width="1.25rem" className="group-aria-[current=page]:text-primary" />
        </div>
      </div>
    </NavLink>
  );
}
