import React from 'react';
import { useParams } from 'react-router-dom';

import { useUnloadProtect } from '../../hooks/navigation';
import { useId } from '../../hooks/useId';
import { commonText } from '../../localization/common';
import { mainText } from '../../localization/main';
import { schemaText } from '../../localization/schema';
import { ajax } from '../../utils/ajax';
import type { RA } from '../../utils/types';
import { removeItem, replaceItem } from '../../utils/utils';
import { Button } from '../Atoms/Button';
import { Form } from '../Atoms/Form';
import { Submit } from '../Atoms/Submit';
import { LoadingContext } from '../Core/Contexts';
import { schema } from '../DataModel/schema';
import type { RelationshipType } from '../DataModel/specifyField';
import { strictGetTable } from '../DataModel/tables';
import type { UniquenessRule } from '../DataModel/uniquenessRules';
import {
  getUniquenessRules,
  useTableUniquenessRules,
  validateUniqueness,
} from '../DataModel/uniquenessRules';
import { userInformation } from '../InitialContext/userInformation';
import { Dialog } from '../Molecules/Dialog';
import { OverlayContext } from '../Router/Router';
import { UnloadProtectDialog } from '../Router/UnloadProtect';
import { UniquenessRuleRow } from './UniquenessRuleRow';

export function TableUniquenessRules(): JSX.Element {
  const isReadOnly = !userInformation.isadmin;

  const { tableName = '' } = useParams();
  const table = strictGetTable(tableName);

  const [tableRules = [], setTableRules, setStoredTableRules] =
    useTableUniquenessRules(table.name);

  const id = useId('uniqueness-rules');
  const formId = id('form');

  const loading = React.useContext(LoadingContext);
  const handleClose = React.useContext(OverlayContext);

  const [storedInitialRules = [], setStoredInitialRules] = React.useState(
    getUniquenessRules(table.name)
  );

  const changesMade = React.useMemo(
    () => JSON.stringify(tableRules) !== JSON.stringify(storedInitialRules),
    [storedInitialRules, tableRules]
  );

  const [unloadProtected, setUnloadProtected] = React.useState(false);
  const [isValidating, setIsValidating] = React.useState(false);
  const [failedRules, setFailedRules] = React.useState<RA<UniquenessRule>>([]);
  const [addValidationFailed, setAddValidationFailed] = React.useState(false);
  const validationPending = React.useRef(false);
  useUnloadProtect(changesMade, mainText.leavePageConfirmationDescription());

  const saveBlocked = React.useMemo(
    () =>
      isValidating ||
      failedRules.length > 0 ||
      tableRules.some(({ duplicates }) => duplicates.totalDuplicates !== 0),
    [isValidating, tableRules, failedRules]
  );

  const fields = React.useMemo(
    () => table.literalFields.filter((field) => !field.isVirtual),
    [table]
  );

  const relationships = React.useMemo(
    () =>
      table.relationships.filter(
        (relationship) =>
          (['many-to-one', 'one-to-one'] as RA<RelationshipType>).includes(
            relationship.type
          ) && !relationship.isVirtual
      ),
    [table]
  );

  const handleRuleValidation = React.useCallback(
    (newRule: UniquenessRule, index: number, previousRule?: UniquenessRule) => {
      if (validationPending.current) return;
      validationPending.current = true;
      setIsValidating(true);
      const filteredRule: UniquenessRule = {
        ...newRule,
        fields: newRule.fields.filter(
          (field, index) => newRule.fields.indexOf(field) === index
        ),
        scopes: newRule.scopes.filter(
          (scope, index) => newRule.scopes.indexOf(scope) === index
        ),
      };
      loading(
        validateUniqueness(
          table.name,
          filteredRule.fields as unknown as RA<never>,
          filteredRule.scopes as unknown as RA<never>
        )
          .then(
            (duplicates) => {
              setTableRules((previous = []) =>
                replaceItem(previous, index, {
                  rule: filteredRule,
                  duplicates,
                })
              );
              if (previousRule === undefined) setAddValidationFailed(false);
              else
                setFailedRules((failed) =>
                  failed.filter((rule) => rule !== previousRule)
                );
            },
            (error: unknown) => {
              if (previousRule === undefined) setAddValidationFailed(true);
              else
                setFailedRules((failed) =>
                  failed.includes(previousRule)
                    ? failed
                    : [...failed, previousRule]
                );
              throw error;
            }
          )
          .finally(() => {
            validationPending.current = false;
            setIsValidating(false);
          })
      );
    },
    [loading, table.name, setTableRules]
  );

  return (
    <Dialog
      buttons={
        <>
          <Button.Small
            className="w-fit !ring-0"
            disabled={isReadOnly || isValidating}
            onClick={(): void =>
              handleRuleValidation(
                {
                  id: null,
                  modelName: table.name,
                  fields: [fields[0].name],
                  isDatabaseConstraint: false,
                  scopes: [],
                },
                tableRules.length
              )
            }
          >
            {schemaText.addUniquenessRule()}
          </Button.Small>
          <span className="-ml-2 flex-1" />
          <Button.DialogClose disabled={isValidating}>
            {commonText.close()}
          </Button.DialogClose>
          <Submit.Save disabled={!changesMade || saveBlocked} form={formId}>
            {commonText.save()}
          </Submit.Save>
        </>
      }
      header={schemaText.tableUniquenessRules({ tableName: table.name })}
      icon={saveBlocked ? 'error' : 'info'}
      modal
      onClose={(): void => {
        if (validationPending.current) return;
        if (changesMade) setUnloadProtected(true);
        else handleClose();
      }}
    >
      <Form
        id={formId}
        onSubmit={(): void => {
          if (
            isReadOnly ||
            !changesMade ||
            saveBlocked ||
            validationPending.current
          )
            return;
          loading(
            ajax(
              `/businessrules/uniqueness_rules/${schema.domainLevelIds.discipline}/`,
              {
                // eslint-disable-next-line @typescript-eslint/naming-convention
                headers: { Accept: 'application/json' },
                method: 'PUT',
                body: {
                  rules: tableRules.map(({ rule }) => rule),
                  model: table.name,
                },
              }
            ).then((): void => {
              void setStoredTableRules(tableRules);
              return void setStoredInitialRules(tableRules);
            })
          );
        }}
      >
        {(addValidationFailed || failedRules.length > 0) && (
          <p role="alert">{schemaText.uniquenessValidationFailed()}</p>
        )}
        {addValidationFailed && (
          <Button.Small onClick={(): void => setAddValidationFailed(false)}>
            {commonText.dismiss()}
          </Button.Small>
        )}
        <table className="grid-table grid-cols-[2fr_1fr] gap-2 gap-y-4 overflow-auto">
          <thead>
            <tr>
              <td>{schemaText.uniqueFields()}</td>
              <td>{schemaText.scope()}</td>
            </tr>
          </thead>
          <tbody>
            {tableRules?.map(({ rule, duplicates }, index) => (
              <UniquenessRuleRow
                fetchedDuplicates={duplicates}
                fields={fields}
                formId={formId}
                isReadOnly={isReadOnly}
                isValidating={isValidating}
                key={index}
                relationships={relationships}
                rule={rule}
                table={table}
                onChange={(newRule): void =>
                  handleRuleValidation(newRule, index, rule)
                }
                onEditClosed={(): void =>
                  setFailedRules((failed) =>
                    failed.filter((failedRule) => failedRule !== rule)
                  )
                }
                onRemoved={(): void => {
                  setFailedRules((failed) =>
                    failed.filter((failedRule) => failedRule !== rule)
                  );
                  setTableRules(removeItem(tableRules, index));
                }}
              />
            ))}
          </tbody>
        </table>
      </Form>
      {unloadProtected && (
        <UnloadProtectDialog
          onCancel={(): void => setUnloadProtected(false)}
          onConfirm={handleClose}
        >
          {mainText.leavePageConfirmationDescription()}
        </UnloadProtectDialog>
      )}
    </Dialog>
  );
}
