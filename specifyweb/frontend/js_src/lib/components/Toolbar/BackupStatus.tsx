import React from 'react';
import { useParams } from 'react-router-dom';

import { backupText } from '../../localization/backup';
import { commonText } from '../../localization/common';
import { headerText } from '../../localization/header';
import { notificationsText } from '../../localization/notifications';
import { ajax } from '../../utils/ajax';
import { Progress } from '../Atoms';
import { Button } from '../Atoms/Button';
import { dialogIcons } from '../Atoms/Icons';
import { SECOND } from '../Atoms/timeUnits';
import { loadingGif } from '../Molecules';
import { Dialog, dialogClassNames } from '../Molecules/Dialog';
import { OverlayContext } from '../Router/Router';

type TaskStatus = 'FAILED' | 'RUNNING' | 'SUCCEEDED';

type BackupTask = {
  readonly taskstatus: TaskStatus;
  readonly taskprogress: {
    readonly total: number;
    readonly current: number;
  };
  readonly download_available?: boolean;
  readonly response?: string;
};

export function BackupStatus({
  taskId,
  onClose: handleClose,
}: {
  readonly taskId: string;
  readonly onClose: () => void;
}): JSX.Element {
  const [task, setTask] = React.useState<BackupTask>({
    taskstatus: 'RUNNING',
    taskprogress: { total: 1, current: 0 },
  });
  const { taskstatus: status, response: traceback } = task;
  const { total, current } = task.taskprogress;
  const canDownload =
    status === 'SUCCEEDED' && task.download_available !== false;
  const percentage = Math.round((current / Math.max(1, total)) * 100);

  React.useEffect(() => {
    let stop = false;
    const tick = () =>
      void ajax<BackupTask>(`/api/backup/status/${taskId}/`, {
        headers: { Accept: 'application/json' } as any,
      })
        .then(({ data }) => {
          if (stop) return;
          setTask(data);
          if (data.taskstatus === 'RUNNING')
            globalThis.setTimeout(tick, 2 * SECOND);
        })
        .catch(() => {
          if (!stop) globalThis.setTimeout(tick, 2 * SECOND);
        });
    tick();
    return () => {
      stop = true;
    };
  }, [taskId]);

  const isFinalizing = status === 'RUNNING' && percentage >= 100;

  return (
    <Dialog
      buttons={
        canDownload ? (
          <div className="flex gap-2">
            <Button.Info
              onClick={() => {
                window.location.href = `/api/backup/download/${taskId}/`;
              }}
            >
              {notificationsText.download()}
            </Button.Info>
            <Button.DialogClose>{commonText.close()}</Button.DialogClose>
          </div>
        ) : (
          <Button.DialogClose>{commonText.close()}</Button.DialogClose>
        )
      }
      className={{ container: dialogClassNames.narrowContainer }}
      dimensionsKey="backup-progress"
      header={headerText.backupDatabase()}
      icon={status === 'SUCCEEDED' ? dialogIcons.success : dialogIcons.error}
      onClose={handleClose}
    >
      {status === 'FAILED' ? (
        <div className="flex flex-col gap-2">
          <p className="text-red-600">{backupText.failed()}</p>
          {traceback && (
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap text-xs">
              {traceback}
            </pre>
          )}
        </div>
      ) : status === 'SUCCEEDED' ? (
        <div className="flex flex-col gap-2">
          <p>{backupText.completed()}</p>
          {!canDownload && <p>{backupText.archiveUnavailable()}</p>}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {isFinalizing ? (
            <div className="flex items-center gap-2">
              {loadingGif}
              <span>{backupText.compressing()}</span>
            </div>
          ) : (
            <>
              <Progress max={total} value={current} />
              <p>{`${percentage}%`}</p>
            </>
          )}
        </div>
      )}
    </Dialog>
  );
}

export function BackupStatusOverlay(): JSX.Element | null {
  const { taskId } = useParams<{ readonly taskId: string }>();
  const handleClose = React.useContext(OverlayContext);
  if (!taskId) return null;
  return <BackupStatus taskId={taskId} onClose={handleClose} />;
}
