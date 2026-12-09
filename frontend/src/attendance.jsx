import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, useAction, useData } from './api';
import { Alert, Button, dateLabel, Dialog, Heading, Load } from './ui';
import { faceMatches, readFaceEnrollment, removeFaceEnrollment, saveFaceEnrollment } from './attendance-device';
import './attendance.css';

function FaceCamera({ enrolling, onCapture, onClose }) {
  const video = useRef(null);
  const describe = useRef(null);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState('');
  const capture = useAction();

  useEffect(() => {
    const preview = video.current;
    let stream;
    let closed = false;
    const stop = () => {
      stream?.getTracks().forEach(track => track.stop());
      preview.srcObject = null;
    };
    const onHidden = () => { if (document.hidden) onClose(); };
    document.addEventListener('visibilitychange', onHidden);

    async function start() {
      try {
        const { loadFaceModel } = await import('./attendance-face-model');
        describe.current = await loadFaceModel();
      } catch {
        if (!closed) setProblem('The face matching model did not load. Close the camera to check in manually.');
        return;
      }
      if (closed) return;
      if (document.hidden) { onClose(); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
          facingMode: { ideal: 'user' }, width: { ideal: 640 }, height: { ideal: 480 },
        } });
        if (closed) { stop(); return; }
        if (document.hidden) { stop(); onClose(); return; }
        preview.srcObject = stream;
        await preview.play();
        if (!closed) setReady(true);
      } catch (error) {
        stop();
        if (!closed) setProblem(error.name === 'NotAllowedError'
          ? 'Camera permission was not granted. Allow the camera in your browser or check in manually.'
          : 'Could not start the camera. Close this dialog to check in manually.');
      }
    }
    start();
    return () => {
      closed = true;
      document.removeEventListener('visibilitychange', onHidden);
      stop();
    };
  }, [onClose]);

  async function useFrame() {
    const preview = video.current;
    if (!preview.videoWidth || !preview.videoHeight) throw new Error('Wait for the camera preview, then try again.');
    const scale = Math.min(1, 640 / Math.max(preview.videoWidth, preview.videoHeight));
    const frame = document.createElement('canvas');
    frame.width = Math.max(1, Math.round(scale * preview.videoWidth));
    frame.height = Math.max(1, Math.round(scale * preview.videoHeight));
    let descriptor;
    try {
      frame.getContext('2d').drawImage(preview, 0, 0, frame.width, frame.height);
      descriptor = await describe.current(frame);
    } finally {
      frame.width = frame.height = 0;
    }
    if (video.current !== preview || document.hidden) return;
    onCapture(descriptor);
  }

  return <Dialog title={enrolling ? 'Set up face matching' : 'Camera check-in'} onClose={onClose}>
    <div className="stack">
      <p>Find even light and look straight at the camera. Make sure only your face is in view.</p>
      <div className="attendance-preview" hidden={!ready}><video ref={video} muted playsInline aria-label="Your camera preview" /></div>
      {!ready && !problem && <p role="status" className="muted">Preparing the camera…</p>}
      <Alert error={problem || capture.error} />
      <div className="row wrap">
        <Button primary disabled={!ready} busy={capture.busy} onClick={() => capture.run(useFrame)}>
          {enrolling ? 'Save face on this browser' : 'Match face and check in'}
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </div>
  </Dialog>;
}

function initialEnrollment(memberId) {
  try { return readFaceEnrollment(window.localStorage, memberId) ? 'saved' : 'none'; }
  catch { return 'unavailable'; }
}

export function Attendance({ memberId }) {
  const query = useData('/attendance');
  const action = useAction();
  const [enrollment, setEnrollment] = useState(() => initialEnrollment(memberId));
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState('');
  const closeDialog = useCallback(() => setDialog(null), []);
  const cameraAvailable = window.isSecureContext && Boolean(navigator.mediaDevices?.getUserMedia) && enrollment !== 'unavailable';

  useEffect(() => {
    const refresh = () => { if (!document.hidden) query.reload(); };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [query.reload]);

  function checkIn(method) {
    setNotice('');
    return action.run(async () => {
      const { visit, created } = await api('/attendance', { method: 'POST', body: { method } });
      query.setData(history => ({ ...history, today: visit.date,
        visits: [visit, ...history.visits.filter(item => item.id !== visit.id)].slice(0, 30) }));
      query.reload();
      setNotice(created ? 'Gym visit recorded.' : 'You already checked in today.');
    });
  }

  function useFace(descriptor) {
    if (dialog === 'enroll') {
      saveFaceEnrollment(window.localStorage, memberId, descriptor);
      setEnrollment('saved');
      setNotice('Face saved on this browser for future check-ins.');
      closeDialog();
      return;
    }
    const enrolled = readFaceEnrollment(window.localStorage, memberId);
    if (!enrolled) {
      setEnrollment('none');
      setNotice('No face is saved on this browser. Set up face matching again or check in manually.');
      closeDialog();
      return;
    }
    if (!faceMatches(enrolled, descriptor)) throw new Error('That face did not match. Try again in better light or check in manually.');
    closeDialog();
    checkIn('DEVICE_FACE_MATCH');
  }

  return <>
    <Heading title="Gym Attendance" back="/today">Log your gym visits and see when you last checked in.</Heading>
    <Load query={query}>{history => {
      const today = history.visits.find(visit => visit.date === history.today);
      const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: history.zone });
      return <div className="attendance-layout">
        <section className="panel stack attendance-today" aria-labelledby="attendance-today">
          <h2 id="attendance-today" className="attendance-day">{dateLabel(history.today, { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
          {today ? <p className="attendance-result">Checked in at <time dateTime={today.checkedInAt}>{time.format(new Date(today.checkedInAt))}</time>.</p> : <>
            <p>At the gym? Record one visit for today.</p>
            <div className="row wrap">
              <Button primary busy={action.busy} onClick={() => checkIn('MANUAL')}>Check in manually</Button>
              {cameraAvailable && <Button disabled={action.busy} onClick={() => setDialog(enrollment === 'saved' ? 'match' : 'consent')}>
                {enrollment === 'saved' ? 'Check in with camera' : 'Set up face matching'}
              </Button>}
            </div>
            {!cameraAvailable && <p className="muted small">Camera check-in needs a supported camera, HTTPS or localhost, and browser storage. Manual check-in still works.</p>}
          </>}
          {notice && <p role="status">{notice}</p>}
          <Alert error={action.error} />
          <details className="attendance-privacy">
            <summary>Camera and privacy</summary>
            <p className="muted small">Camera check-in is optional. The face template stays in this browser, and no camera images are saved or uploaded. The visit can store a reported match. It does not verify identity or gym access.</p>
            <div className="row wrap">
              {today && cameraAvailable && enrollment === 'none' && <Button disabled={action.busy} onClick={() => setDialog('consent')}>Set up face matching</Button>}
              {enrollment === 'saved' && <Button disabled={action.busy} onClick={() => {
                setNotice('');
                action.run(() => {
                  removeFaceEnrollment(window.localStorage, memberId);
                  setEnrollment('none');
                  setNotice('Face removed from this browser. Your past visits are unchanged.');
                });
              }}>Remove face from this browser</Button>}
              <Button disabled={action.busy} onClick={() => setDialog('delete')}>Remove saved match results</Button>
            </div>
          </details>
        </section>
        <section className="panel stack attendance-history" aria-labelledby="attendance-history">
          <div className="row wrap spread">
            <h2 id="attendance-history">Recent visits</h2>
            <Button disabled={query.loading || action.busy} onClick={query.reload}>Refresh</Button>
          </div>
          {history.visits.length === 0 ? <p className="muted">No visits yet. Your first check-in will appear here.</p> :
            <ol className="clean divider attendance-list">{history.visits.map(visit => <li key={visit.id}>
              <span><time dateTime={visit.date}>{dateLabel(visit.date)}</time>{' at '}
                <time dateTime={visit.checkedInAt}>{time.format(new Date(visit.checkedInAt))}</time></span>
              <span className="muted small">{visit.deviceMatchAt ? 'Camera match reported' : 'Visit logged'}</span>
            </li>)}</ol>}
        </section>
      </div>;
    }}</Load>
    {dialog === 'consent' && <Dialog title="Save your face on this browser?" onClose={closeDialog}>
      <p>With your consent, this browser will use the camera to make a face template and store it for this account. Use a personal device; anyone with access to this browser’s site data may be able to read the template.</p>
      <p>The app compares future captures on this browser. It does not save photos or send the template to the server. A successful check-in can save a reported match to your visit. You can remove the template and the saved results separately.</p>
      <div className="row wrap"><Button primary onClick={() => setDialog('enroll')}>Agree and open camera</Button><Button onClick={closeDialog}>Cancel</Button></div>
    </Dialog>}
    {(dialog === 'enroll' || dialog === 'match') && <FaceCamera enrolling={dialog === 'enroll'} onClose={closeDialog} onCapture={useFace} />}
    {dialog === 'delete' && <Dialog title="Remove saved match results?" onClose={closeDialog}>
      <p>This removes all camera match results from your account. Your visits and any face template on this browser stay unchanged.</p>
      <div className="row wrap"><Button className="danger" onClick={() => {
        closeDialog();
        setNotice('');
        action.run(async () => {
          await api('/attendance/device-matches', { method: 'DELETE' });
          query.reload();
          setNotice('Saved match results removed. Your visits were kept.');
        });
      }}>Remove match results</Button><Button onClick={closeDialog}>Cancel</Button></div>
    </Dialog>}
  </>;
}
