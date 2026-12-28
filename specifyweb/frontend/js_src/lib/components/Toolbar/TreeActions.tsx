/**
 * Tree actions dropdown and menu
 */

import React from 'react';
import type { LocalizedString } from 'typesafe-i18n';

import { commonText } from '../../localization/common';
import { headerText } from '../../localization/header';
import { treeText } from '../../localization/tree';
import { ajax } from '../../utils/ajax';
import { ping } from '../../utils/ajax/ping';
import { parseRebuildResponse } from '../../utils/treeRebuild';
import { type RA } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { hasPermission } from '../Permissions/helpers';

const TREE_RESOURCES = {
  Taxon: '/tree/edit/taxon',
  Geography: '/tree/edit/geography',
  Storage: '/tree/edit/storage',
  GeologicTimePeriod: '/tree/edit/geologictimeperiod',
  LithoStrat: '/tree/edit/lithostrat',
  TectonicUnit: '/tree/edit/tectonicunit',
} as const;

type TreeNameKey = keyof typeof TREE_RESOURCES;
type ActionKey = 'rebuildAccepted' | 'rebuildSynonyms' | 'repair';

type TreeActionsProps = {
  readonly treeName: string;
  readonly treeDefinition: any;
};

type ActionDef = {
  readonly key: ActionKey;
  readonly can: boolean;
  readonly label: () => LocalizedString;
  readonly description: () => LocalizedString;
  readonly run: () => void;
};

function ActionsMenu({
  treeName,
  treeDefinition,
}: TreeActionsProps): JSX.Element | null {
  const [result, setResult] = React.useState<{
    readonly accepted: number;
    readonly synonyms: number;
    readonly total: number;
  } | null>(null);
  const [isRunning, setIsRunning] = React.useState(false);
  const [repairStatus, setRepairStatus] = React.useState<'idle' | 'success'>(
    'idle'
  );
  const [hoveredAction, setHoveredAction] = React.useState<ActionKey | null>(
    null
  );

  if (typeof treeDefinition !== 'object') return null;
  if (!(treeName in TREE_RESOURCES)) return null;

  const canRebuild = hasPermission(
    TREE_RESOURCES[treeName as TreeNameKey],
    'rebuild_fullname'
  );
  const canRepair = hasPermission(
    TREE_RESOURCES[treeName as TreeNameKey],
    'repair'
  );

  if (!canRebuild && !canRepair) return null;

  const id = treeDefinition.get('id');

  const trigger = (withSynonyms: boolean): void => {
    setIsRunning(true);
    setResult(null);
    setRepairStatus('idle');
    ajax<unknown>(
      `/trees/specify_tree/${treeName.toLowerCase()}/${id}/rebuild_fullname/${withSynonyms ? '?rebuild_synonyms=true' : ''}`,
      {
        method: 'POST',
        headers: { Accept: 'application/json' },
        errorMode: 'dismissible',
      }
    )
      .then(({ data }) => setResult(parseRebuildResponse(data)))
      .finally(() => setIsRunning(false));
  };

  const triggerRepair = (): void => {
    if (!canRepair) return;
    setIsRunning(true);
    setResult(null);
    setRepairStatus('idle');
    ping(`/trees/specify_tree/${treeName.toLowerCase()}/repair/`, {
      method: 'POST',
      errorMode: 'dismissible',
    })
      .then(() => setRepairStatus('success'))
      .finally(() => setIsRunning(false));
  };

  const actions: RA<ActionDef> = [
    {
      key: 'repair',
      can: canRepair,
      label: () => headerText.repairTree(),
      description: () => treeText.repairTreeDescription(),
      run: triggerRepair,
    },
    {
      key: 'rebuildAccepted',
      can: canRebuild,
      label: () => treeText.rebuildNames(),
      description: () => treeText.rebuildNamesDescription(),
      run: () => trigger(false),
    },
    {
      key: 'rebuildSynonyms',
      can: canRebuild,
      label: () => treeText.rebuildNamesSynonyms(),
      description: () => treeText.rebuildNamesSynonymsDescription(),
      run: () => trigger(true),
    },
  ];

  const visibleActions = actions.filter((action) => action.can);

  const status: React.ReactNode = isRunning ? (
    <span className="text-xs">{commonText.working()}</span>
  ) : result && canRebuild ? (
    result.total > 0 ? (
      <div className="text-xs">
        {treeText.rebuildResult({
          total: result.total,
          accepted: result.accepted,
          synonyms: result.synonyms,
        })}
      </div>
    ) : (
      <div className="text-xs italic">{treeText.noFullNamesUpdated()}</div>
    )
  ) : repairStatus === 'success' && (!canRebuild || !result) ? (
    <div className="text-xs text-green-600 dark:text-green-400">
      {headerText.treeRepairComplete()}
    </div>
  ) : hoveredAction ? (
    (() => {
      const current = actions.find((action) => action.key === hoveredAction);
      return current ? (
        <div className="text-xs leading-snug opacity-80">
          {current.description()}
        </div>
      ) : null;
    })()
  ) : null;

  return (
    <div className="flex flex-col gap-1 p-2 bg-[color:var(--background)] rounded">
      <div className="flex flex-col gap-2">
        {visibleActions.map((action) => (
          <Button.Secondary
            disabled={isRunning}
            key={action.key}
            onClick={(event): void => {
              event.preventDefault();
              action.run();
            }}
            onMouseEnter={(): void => setHoveredAction(action.key)}
            onMouseLeave={(): void =>
              setHoveredAction((previousHovered) =>
                previousHovered === action.key ? null : previousHovered
              )
            }
          >
            <>{action.label()}</>
          </Button.Secondary>
        ))}
      </div>
      <div>{status}</div>
    </div>
  );
}

export function TreeActionsDropdown({
  treeName,
  treeDefinition,
}: TreeActionsProps): JSX.Element | null {
  const [open, setOpen] = React.useState(false);
  const anchorRef = React.useRef<HTMLButtonElement | null>(null);
  const menuRef = React.useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = React.useState<{
    readonly top?: number;
    readonly bottom?: number;
    readonly left: number;
    readonly maxHeight: number;
  } | null>(null);

  const hasAnyPermission = React.useMemo(() => {
    if (!(treeName in TREE_RESOURCES)) return false;
    return (
      hasPermission(
        TREE_RESOURCES[treeName as TreeNameKey],
        'rebuild_fullname'
      ) || hasPermission(TREE_RESOURCES[treeName as TreeNameKey], 'repair')
    );
  }, [treeName]);

  const closeMenu = (): void => {
    setOpen(false);
    anchorRef.current?.focus({ preventScroll: true });
  };

  React.useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const menu = menuRef.current;
    if (!open || !anchor || !menu) return undefined;

    // Keep the popup in the dialog's focus scope while escaping its clipping
    // and the transformed containing block created by the draggable dialog.
    const popover = menu as HTMLDivElement & {
      readonly showPopover?: () => void;
    };
    if (typeof popover.showPopover === 'function') {
      popover.setAttribute('popover', 'manual');
      popover.showPopover();
    } else {
      menu.style.position = 'static';
    }

    const updatePosition = (): void => {
      const rect = anchor.getBoundingClientRect();
      const gap = 4;
      const below = Math.max(0, window.innerHeight - rect.bottom - gap);
      const above = Math.max(0, rect.top - gap);
      const height = menu.scrollHeight + menu.offsetHeight - menu.clientHeight;
      const placeAbove = height > below && above > below;
      setPosition({
        top: placeAbove ? undefined : rect.bottom + gap,
        bottom: placeAbove ? window.innerHeight - rect.top + gap : undefined,
        left: Math.max(
          0,
          Math.min(
            rect.right - menu.offsetWidth,
            window.innerWidth - menu.offsetWidth
          )
        ),
        maxHeight: placeAbove ? above : below,
      });
    };
    updatePosition();
    menu.querySelector('button')?.focus({ preventScroll: true });

    const content = menu.firstElementChild;
    const observer =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(updatePosition);
    if (content) observer?.observe(content);

    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    return (): void => {
      observer?.disconnect();
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [open]);

  React.useEffect(() => {
    if (!open) return undefined;

    const onClick = (event: MouseEvent): void => {
      if (
        anchorRef.current?.contains(event.target as Node) ||
        menuRef.current?.contains(event.target as Node)
      ) {
        return;
      }
      closeMenu();
    };

    window.addEventListener('mousedown', onClick, { capture: true });

    return () => {
      window.removeEventListener('mousedown', onClick, { capture: true });
    };
  }, [open]);

  if (!hasAnyPermission) return null;

  return (
    <>
      <Button.Icon
        aria-expanded={open}
        aria-label={headerText.treeOptions()}
        icon="cog"
        title={headerText.treeOptions()}
        onClick={(event): void => {
          event.preventDefault();
          if (open) {
            closeMenu();
            return;
          }
          anchorRef.current = event.currentTarget as HTMLButtonElement;
          setOpen(true);
        }}
      />
      {open && (
        <div
          aria-label={headerText.treeOptions()}
          className="fixed m-0 w-64 max-w-full overflow-y-auto rounded border border-gray-300 p-0 shadow-lg dark:border-gray-600"
          ref={menuRef}
          role="group"
          style={{
            top: position?.top ?? 'auto',
            right: 'auto',
            bottom: position?.bottom ?? 'auto',
            left: position?.left ?? 'auto',
            maxHeight: position?.maxHeight,
          }}
          onKeyDown={(event): void => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            closeMenu();
          }}
        >
          <ActionsMenu treeDefinition={treeDefinition} treeName={treeName} />
        </div>
      )}
    </>
  );
}
