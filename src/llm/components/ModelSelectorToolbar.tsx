import React from 'react';
import { useProgramState } from '../Sidebar';
import clsx from 'clsx';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faExpand, faMagnifyingGlass } from '@fortawesome/free-solid-svg-icons';
import { Vec3 } from '@/src/utils/vector';
import { Mat4f } from '@/src/utils/matrix';
import { computeExampleCameraFit, focusAllModelsPanorama, focusModelExample } from '../Program';

export const ModelSelectorToolbar: React.FC<{
}> = () => {
    let progState = useProgramState();

    function makeButton(egIndex: number) {

        let example = progState.examples[egIndex] ?? progState.mainExample;
        if (!example) return null;

        let isActive = progState.currExampleId === egIndex;

        function handleClick() {
            focusModelExample(progState, egIndex);
        }

        return <div key={egIndex} className={clsx('m-1.5 px-2.5 py-1 rounded shadow cursor-pointer text-xs font-medium hover:bg-blue-300', isActive ? 'bg-blue-200 ring-1 ring-blue-500 font-bold' : 'bg-white')} onClick={handleClick}>
            {example.name}
        </div>;
    }

    function onExpandClick() {
        let example = progState.examples[progState.currExampleId] ?? progState.mainExample;
        progState.camera.desiredCamera = computeExampleCameraFit(example);
        progState.markDirty();
    }

    function onMagnifyClick() {
        let example = progState.examples[progState.currExampleId] ?? progState.mainExample;
        let layout = example.layout ?? progState.layout;

        let obj = layout.residual0;
        let modelTarget = new Vec3(obj.x, obj.y, obj.z);
        let modelMtx = progState.camera.modelMtx.mul(Mat4f.fromTranslation(example.offset))

        let center = modelMtx.mulVec3Proj(modelTarget);
        let zoom = progState.currExampleId === -1 ? 0.7 : Math.max(4, layout.shape.C / 160);
        progState.camera.desiredCamera = {
            center, angle: new Vec3(270, 4.5, zoom),
        };
        progState.markDirty();

    }

    return <div className='absolute top-0 left-0 right-0 flex flex-col pointer-events-none'>
        <div className='mt-2 ml-2 mr-2 flex flex-row flex-wrap pointer-events-auto'>
            {makeButton(0)}
            {makeButton(-1)}
            {makeButton(1)}
            {makeButton(2)}
            {makeButton(3)}
            {makeButton(4)}
            {makeButton(5)}
            {makeButton(6)}
            {makeButton(7)}
            <div
                className={clsx(
                    'm-1.5 px-2.5 py-1 rounded shadow cursor-pointer text-xs font-bold hover:bg-amber-200',
                    progState.currExampleId === -99 ? 'bg-amber-300 ring-1 ring-amber-600' : 'bg-amber-100 text-amber-950'
                )}
                onClick={() => focusAllModelsPanorama(progState)}
                title="Panoramic zoom-out to compare all models side-by-side at 1:1 scale"
            >
                View All (1:1)
            </div>
        </div>
        <div className='ml-2 flex flex-row pointer-events-auto w-fit'>
            <div className={clsx('m-2 p-2 bg-white min-w-[2rem] flex justify-center rounded shadow cursor-pointer hover:bg-blue-300')} onClick={onExpandClick} title="Fit active model">
                <FontAwesomeIcon icon={faExpand} />
            </div>
            <div className={clsx('m-2 p-2 bg-white min-w-[2rem] flex justify-center rounded shadow cursor-pointer hover:bg-blue-300')} onClick={onMagnifyClick} title="Zoom in to input block">
                <FontAwesomeIcon icon={faMagnifyingGlass} />
            </div>
        </div>
    </div>;

};
