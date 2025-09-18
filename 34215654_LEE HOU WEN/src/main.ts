/**
 * Inside this file you will use the classes and functions from rx.js
 * to add visuals to the svg element in index.html, animate them, and make them interactive.
 *
 * Study and complete the tasks in observable exercises first to get ideas.
 *
 * Course Notes showing Asteroids in FRP: https://tgdwyer.github.io/asteroids/
 *
 * You will be marked on your functional programming style
 * as well as the functionality that you implement.
 *
 * Document your code!
 */

import "./style.css";

import { fromEvent, interval, merge, of, timer , from, delay, Observable, zip, Subject} from "rxjs";
import { map, filter, scan, mergeMap, takeUntil, mergeWith, switchMap, concatMap,tap } from "rxjs/operators";
import * as Tone from "tone";
import { SampleLibrary } from "./tonejs-instruments";
import { readOnly } from "tone/build/esm/core/util/Interface";
import { not } from "rxjs/internal/util/not";

/** Constants */

const Viewport = {
    CANVAS_WIDTH: 200,
    CANVAS_HEIGHT: 400,
} as const;

const Constants = {
    TICK_RATE_MS: 30,
    SONG_NAME: "RockinRobin",
    MUSIC_INSTRUMENT: ["bass-electric", "violin", "piano", "trumpet", "saxophone", "trombone", "flute"],
} as const;

const Note = {
    RADIUS: 0.07 * Viewport.CANVAS_WIDTH,
    TAIL_WIDTH: 10,
};

// Reference: Applied Week 4
// The abstract class RNG is taken from applied week 4, the scale function is modifyed to get two new parameter, which is min and max to make it easier to scale the hash value to disired range.
abstract class RNG {
    // LCG using GCC's constants
    private static m = 0x80000000; // 2**31
    private static a = 1103515245;
    private static c = 12345;

    /**
     * Call `hash` repeatedly to generate the sequence of hashes.
     * @param seed
     * @returns a hash of the seed
     */
    public static hash = (seed: number) => (RNG.a * seed + RNG.c) % RNG.m;

    /**
     * Takes hash value and scales it to the range [-1, 1]
     */
    public static scale = (hash: number, min: number, max: number) => {
        return min + ((hash / (RNG.m - 1)) * (max - min));
    };
}

interface createNote {
    readonly id: string,
    readonly posX: string,
    readonly posY: number,
    readonly played: boolean,
    readonly userPlayed: boolean,
    readonly instrument: string,
    readonly velocity: number, 
    readonly pitch: number,
    readonly start: number,
    readonly end: number;
}

interface note {
    readonly userPlayed: boolean,
    readonly instrument: string,
    readonly velocity: number, // this is the volumn
    readonly pitch: number,
    readonly start: number,
    readonly end: number;
}

interface State {
    readonly time: number,
    readonly notes: ReadonlyArray<createNote>,
    readonly score: number,
    readonly multiplier: number,
    readonly highscore: number,
    readonly noteCount: number,
    readonly circleArray: ReadonlyArray<createNote>, // works similar as the bullets array in asteroids
    readonly circleExit: ReadonlyArray<createNote>, // works similar as the exit in asteroids
    readonly greenCircle: ReadonlyArray<createNote>,
    readonly redCircle: ReadonlyArray<createNote>,
    readonly blueCircle: ReadonlyArray<createNote>,
    readonly yellowCircle: ReadonlyArray<createNote>,
    readonly gameEnd: boolean;
}

// This is the function that return the data in the csv file in the form of object

/** User input */

type Key = "KeyH" | "KeyJ" | "KeyK" | "KeyL";

type Event = "keydown" | "keyup" | "keypress";

/** Utility functions */

/** State processing */

/**
 * Updates the state by proceeding with one time step.
 *
 * @param s Current state
 * @returns Updated state
 */
const tick = (s: State) => s;

/** Rendering (side effects) */

/**
 * Displays a SVG element on the canvas. Brings to foreground.
 * @param elem SVG element to display
 */
const show = (elem: SVGGraphicsElement) => {
    elem.setAttribute("visibility", "visible");
    elem.parentNode!.appendChild(elem);
};

/**
 * Hides a SVG element on the canvas.
 * @param elem SVG element to hide
 */
const hide = (elem: SVGGraphicsElement) =>
    elem.setAttribute("visibility", "hidden");

/**
 * Creates an SVG element with the given properties.
 *
 * See https://developer.mozilla.org/en-US/docs/Web/SVG/Element for valid
 * element names and properties.
 *
 * @param namespace Namespace of the SVG element
 * @param name SVGElement name
 * @param props Properties to set on the SVG element
 * @returns SVG element
 */
const createSvgElement = (
    namespace: string | null,
    name: string,
    props: Record<string, string> = {},
) => {
    const elem = document.createElementNS(namespace, name) as SVGElement;
    Object.entries(props).forEach(([k, v]) => elem.setAttribute(k, v));
    return elem;
};

/**
 * This is the function called on page load. Your main game loop
 * should be called here.
 */
export function main(csvContents: string, samples: { [key: string]: Tone.Sampler }) {

    const initialState: State = {
        time: 0,
        notes: [],
        score: 0,
        multiplier: 0,
        highscore: 0,
        noteCount: 0,
        circleArray: [],
        circleExit: [],
        greenCircle: [],
        redCircle: [],
        blueCircle: [],
        yellowCircle: [],
        gameEnd: false,
    } as const;

    /**
     * Converts CSV string data into an array of note objects.
     * Reference: Applied Week 3 Exercise 5
     * @param csv - CSV string containing note data.
     * @returns Array of note objects extracted from the CSV data.
     */
    function readingCSV(csv: string): note[] {
        const lines = csv.trim().split("\n")
        return lines.slice(1).map(line => {
            const data = line.split(",");
            return {
                userPlayed: data[0] === "True",
                instrument: data[1],
                velocity: Number(data[2]),
                pitch: Number(data[3]),
                start: Number(data[4]),
                end: Number(data[5])
            }
        })
    }

    const data_array = readingCSV(csvContents) // This is the array which stores all the note object

    /**
     * Plays a note using Tone.js.
     *
     * @param note - The note object containing the properties to play.
     */
    function playMusic(note: createNote) { 
        const duration = (note.end - note.start) // / 1000
        // console.log(note.userPlayed)
        // console.log("Calculated duration:", duration);
        const volumn = note.velocity / 127
        samples[note.instrument].triggerAttackRelease(
            Tone.Frequency(note.pitch, "midi").toNote(),
            duration, // unit: second 
            undefined,
            volumn
        )
    }

    /**
     * Creates a new note object with a unique ID 
     *
     * @param s - The current game state.
     * @param x - The x position of the note.
     * @param userPlayed - Whether the note needs to be played by the user.
     * @param instrument - The instrument for the note.
     * @param velocity - The volumn of the note.
     * @param pitch - The pitch of the note.
     * @param start - The start time of the note.
     * @param end - The end time of the note.
     * @returns An object containing the updated state and the newly created note.
     */
    function creatingNote(s: State, x: string, userPlayed: boolean, instrument: string, velocity: number, pitch: number, start: number, end: number) {
        const note = <createNote>{
            id: `note${s.noteCount}`,
            posX: x,
            posY: 0,
            played: false,
            userPlayed: userPlayed,
            instrument: instrument,
            velocity: velocity,
            pitch: pitch,
            start: start,
            end: end
        }

        // line 253-259 Reference: ChatGPT
        // The following codes is to keep track of the object count so that a unique id is assigned to all the createNotes object
        const updatedState = <State>{
            ...s,
            noteCount: s.noteCount + 1
        }

        return {state: updatedState, note}
    }

    /**
     * Converts an array of note objects into createNote objects, 
     * Reference: ChatGPT
     * @param s - The current game state.
     * @param array - An array of note objects to convert.
     * @returns The updated game state with new createNote objects added as it have 
     *          to keep track of the state to update the noteCount.
     */
    function creatingNoteFromArray(s: State, array: note[]): State {
        let updatedState = s;
        const newNotes = array.map(item => {
            const obj = creatingNote(updatedState, getPosition(item.pitch), item.userPlayed, item.instrument, item.velocity, item.pitch, item.start, item.end)
            updatedState = obj.state
            return obj.note
        })
        return {
            ...updatedState,
            circleArray: [...s.circleArray, ...newNotes]
        }
    }

    const all_notes = creatingNoteFromArray(initialState, data_array).circleArray // This is the array that contains all the createNote object
    const red_notes = all_notes.filter(note => note.userPlayed && getColour(note.pitch) === 'red'); // This is the array that contains createNotes object that will be appear on the red line
    const green_notes = all_notes.filter(note => note.userPlayed && getColour(note.pitch) === 'green'); // This is the array that contains createNotes object that will be appear on the green line
    const blue_notes = all_notes.filter(note => note.userPlayed && getColour(note.pitch) === 'blue'); // This is the array that contains createNotes object that will be appear on the blue line
    const yellow_notes = all_notes.filter(note => note.userPlayed && getColour(note.pitch) === 'yellow'); // This is the array that contains createNotes object that will be appear on the yellow line

    // The usableInitialState is the state that used in the stream
    const usableInitialState: State = {
        time: 0,
        notes: [],
        score: 0,
        multiplier: 0,
        highscore: 0,
        noteCount: 0,
        circleArray: [],
        circleExit: [],
        greenCircle: green_notes,
        redCircle: red_notes,
        blueCircle: blue_notes,
        yellowCircle: yellow_notes,
        gameEnd: false,
    } as const;
    
    class Tick{
        constructor(public readonly elapsed: number){}
    }

    class GreenButton{
        constructor(public readonly pressGreen: boolean){}
    }

    class RedButton{
        constructor(public readonly pressRed: boolean){}
    }

    class BlueButton{
        constructor(public readonly pressBlue: boolean){}
    }

    class YellowButton{
        constructor(public readonly pressYellow: boolean){}
    }

    /**
     * Creates a stream of random numbers based on a source observable.
     * Reference: Applied Week 4
     * @param source$ - Source observable to generate the random number stream.
     * @returns A function that generates a random number stream.
     */
    function createRngStreamFromSource<T>(source$: Observable<T>) {
        return function createRngStream(
            seed: number = 0,
            min: number,
            max: number
        ): Observable<number> {
            const randomNumberStream = source$.pipe(
                scan((accSeed, _) => RNG.hash(accSeed), seed),
                map((accSeed) => RNG.scale(accSeed, min, max)),
            );
    
            return randomNumberStream;
        };
    }

    // line 348-352 Reference: ChatGPT
    const noteSubject = new Subject<void>();
    const randomInstrument$ = createRngStreamFromSource(noteSubject)(0, 0, 6).pipe(map(value => Math.round(value))) // Generating a random number in range [0,6]
    const randomPitch$ = createRngStreamFromSource(noteSubject)(0, 1, 105).pipe(map(value => Math.round(value))) // Generating a random number in range [1,105]
    const randomVelocity$ = createRngStreamFromSource(noteSubject)(0, 1, 127).pipe(map(value => Math.round(value))) // Generating a random number in range [1,127]
    const randomDuration$ = createRngStreamFromSource(noteSubject)(0, 0, 0.5) // Generating a random number in range [0,0.5]

    // Zipping all the generated random values to create a new createNotes object.
    // Reference: ChatGPT
    const randomNote$ = zip(randomInstrument$, randomPitch$, randomVelocity$, randomDuration$).pipe(
        map(([instrument, pitch, velocity, duration]) => {
            const { note } = creatingNote(
                initialState, 
                getPosition(pitch), 
                true, 
                Constants.MUSIC_INSTRUMENT[instrument], 
                velocity, 
                pitch, 
                0, 
                duration
            );
            return note;
        })
    );

    randomNote$.subscribe(note => playMusic(note));

    // Canvas elements
    const svg = document.querySelector("#svgCanvas") as SVGGraphicsElement &
        HTMLElement;
    const preview = document.querySelector(
        "#svgPreview",
    ) as SVGGraphicsElement & HTMLElement;
    const gameover = document.querySelector("#gameOver") as SVGGraphicsElement &
        HTMLElement;
    const container = document.querySelector("#main") as HTMLElement;

    svg.setAttribute("height", `${Viewport.CANVAS_HEIGHT}`);
    svg.setAttribute("width", `${Viewport.CANVAS_WIDTH}`);

    // Text fields
    const multiplier = document.querySelector("#multiplierText") as HTMLElement;
    const scoreText = document.querySelector("#scoreText") as HTMLElement;
    const highScoreText = document.querySelector(
        "#highScoreText",
    ) as HTMLElement;

    /** User input */

    const key$ = fromEvent<KeyboardEvent>(document, "keypress");

    const fromKey = <T>(keyCode: Key, result: () => T) =>
        key$.pipe(
            filter(({ code }) => code === keyCode),
            map(result));
        // if the key pressed is not one of HJKL, it should play a random note

    const greenButtonDown$ = fromKey('KeyH', () =>  new GreenButton(true))
    const redButtonDown$ = fromKey('KeyJ', () => new RedButton(true))
    const blueButtonDown$ = fromKey('KeyK', () => new BlueButton(true))
    const yellowButtonDown$ = fromKey('KeyL', () => new YellowButton(true))

    const greenButtonUp$ = fromKey('KeyH', () =>  new GreenButton(false))
    const redButtonUp$ = fromKey('KeyJ', () => new RedButton(false))
    const blueButtonUp$ = fromKey('KeyK', () => new BlueButton(false))
    const yellowButtonUp$ = fromKey('KeyL', () => new YellowButton(false))

    /**
     * Plays an array of notes (which is the notes that users don't need to play) with a delay based on their start time.
     *
     * @param notes - Array of crateNotes to be played.
     */
    function playNotesWithDelay(notes: createNote[]) {

        const notes$ = from(notes);
      
        notes$
          .pipe(
            mergeMap(note =>{
              return timer(note.start * 1000).pipe(map(()=>note))
              }
            )
          )
          .subscribe(note => {
            playMusic(note); 
            });
    }

    playNotesWithDelay(all_notes.filter(note => !note.userPlayed)) // Playing the backgound notes

    /**
     * Checks if the game has ended based on the current state.
     *
     * @param s - The current game state.
     * @returns The updated game state with the gameEnd flag set if the game has ended.
     */
    function gameEnding(s: State): State {
        const lastNote = all_notes[all_notes.length - 1]
        const currentTime = s.time * Constants.TICK_RATE_MS / 1000
        // console.log(currentTime >= lastNote.end)
        if (currentTime >= lastNote.end) {
            return {
                ...s,
                gameEnd: true
            }
        }
        return s
    }

    /** Determines the rate of time steps */
    const tick$ = interval(Constants.TICK_RATE_MS);

    /**
     * Renders the current state to the canvas.
     *
     * In MVC terms, this updates the View using the Model.
     *
     * @param s Current state
     */
    const render = (s: State) => {
        // Creating circles for the notes that need to be played by the users
        s.circleArray.filter(note => note.userPlayed === true).forEach(note => {
            const createCircle = () => {
                const circle = document.createElementNS(svg.namespaceURI, "circle");
                circle.setAttribute("r", String(Note.RADIUS));
                circle.setAttribute("cx", getPosition(note.pitch));
                circle.setAttribute("cy", "0"); // Start at the top
                circle.setAttribute("style", `fill: ${getColour(note.pitch)}`);
                circle.setAttribute("id", note.id);
                circle.classList.add("shadow", "circle");
                svg.appendChild(circle);
                return circle;

            }
            let circle = document.getElementById(note.id) || createCircle();
            circle.setAttribute("cy", String(note.posY)) // Updating the position of the circles
        })

        // Removing the circles from the canvas when they are considered as expired
        s.circleExit.forEach(note => {
            const circle = document.getElementById(note.id);
            if(note.played === true) {playMusic(note)}
            if(circle) {svg.removeChild(circle)}
        })

        // Updating the score
        scoreText.innerText = String(s.score)

        // When the game has ended, show the sign of game over
        if(gameEnding(s).gameEnd === true) {
                show(gameover);
            } else {
                hide(gameover);
            }
    }
    

    /**
     * Moves a note circle down the canvas.
     *
     * @param o - The note object to move.
     * @returns A new note object with updated position.
     */
    const moveCircle = (o: createNote) => <createNote>{
        ...o,
        posY: o.posY + 5.2
    }

    /**
     * Updates the state by advancing time and moving notes.
     *
     * @param s - The current game state.
     * @param elapsed - The elapsed time.
     * @returns The updated game state.
     */
    const tick = (s: State, elapsed: number):State => {

        const isInArea = (note: createNote) => note.posY < Viewport.CANVAS_HEIGHT; // Check whether the note is still in the canvas
        const expiredCircle: createNote[] = s.circleArray.filter(note => !isInArea(note)); // Filter the notes that are not in the canvas
        const activeCircle =  s.circleArray.filter(note => isInArea(note)); // Filter the notes that are still in the canvas
        return <State> { // Update the state
            ...s,
            circleArray: activeCircle.map(note => moveCircle(note)), // Update the note's position using moveCircle
            circleExit: expiredCircle,
            time: elapsed
        }
    }

    // Stated the notes that should be align with the circles will be generated 2 seconds before its start time.
    const clock$ = from(all_notes.filter(note => note.userPlayed === true)).pipe(
        mergeMap(note => timer((note.start - 2) * 1000).pipe(map(() => note)))
    )

     /**
     * Moves a note circle down the canvas.
     *
     * @param note - The createNote object.
     * @returns A createNote object with the played attribute is changed to true.
     */
    function playedDetector(note: createNote): createNote {
        return {
            ...note,
            played: true
        }
    }

    /**
     * Updates the game state based on user input or game events.
     *
     * @param s - The current game state.
     * @param e - The event or input to process.
     * @returns The updated game state.
     */
    const reduceState = (s: State, e: GreenButton | YellowButton | RedButton | BlueButton | Tick | createNote): State => {
        const currentTime = s.time * Constants.TICK_RATE_MS / 1000; // Converting the game's internal time to seconds
        const isInRange = (note: createNote) => Math.abs(note.start - currentTime) <= 0.1; // Check when a colour button is pressed, is there any notes around the current time
    
        // The logic when the event are colour button are the same
        if (e instanceof GreenButton) {
            if (e.pressGreen) {
                const note = s.greenCircle.filter(note => isInRange(note)); // Filter the note that are in the range
                if (note.length !== 0) { // If there are some notes in the range
                    const expiredCircle: createNote[] = note.map(n => playedDetector(n)); // Mark the notes in the range is expired
                    const expiredId = expiredCircle.map((note)=>note.id) // Taking the ids of the expired notes
                    return { ...s, 
                        score: s.score + 1, 
                        circleExit: expiredCircle,
                        circleArray: s.circleArray.filter(n => !expiredId.includes(n.id)), // filter the notes that are not expired from the active array
                        greenCircle: s.greenCircle.filter(note => !isInRange(note)) // filter the notes that are not expired from the colour array
                    }; 
                } else if (note.length === 0 && s.score > 0) { // if the colour button in pressed and there is no notes in the range and the score larger than 0, the score will decrease
                    return {...s, score: s.score - 1};
                } else { // if the players accidentally pressed the colour buttons and there is no notes in the range, a random note is generated and played
                    noteSubject.next() // Reference: ChatGPT
                }
            }
        } else if (e instanceof RedButton) {
            if (e.pressRed) {
                const redNote = s.redCircle.filter(note => isInRange(note));
                
                if (redNote.length !== 0) {
                    const redExpiredCircle: createNote[] = redNote.map(n => playedDetector(n));
                    const redExpiredId = redExpiredCircle.map((note)=>note.id);
                    return { ...s, 
                        score: s.score + 1, 
                        circleExit: redExpiredCircle, 
                        circleArray: s.circleArray.filter(n => !redExpiredId.includes(n.id)),
                        redCircle: s.redCircle.filter(note => !isInRange(note))
                    }; 
                } else if (redNote.length === 0 && s.score > 0) {
                    return {...s, score: s.score - 1};
                } else {
                    noteSubject.next()
                }
            }
        } else if (e instanceof BlueButton) {
            if (e.pressBlue) {
                const blueNote = s.blueCircle.filter(note => isInRange(note));
                if (blueNote.length !== 0) {
                    const blueExpiredCircle: createNote[] = blueNote.map(n => playedDetector(n));
                    const blueExpiredId = blueExpiredCircle.map((note)=>note.id);
                    return { ...s, 
                        score: s.score + 1, 
                        circleExit: blueExpiredCircle, 
                        circleArray: s.circleArray.filter(n => !blueExpiredId.includes(n.id)),
                        blueCircle: s.blueCircle.filter(note => !isInRange(note))
                    }; 
                } else if (blueNote.length === 0 && s.score > 0) {
                    return {...s, score: s.score - 1};
                } else {
                    noteSubject.next()
                }
            }
        } else if (e instanceof YellowButton) {
            if (e.pressYellow) {
                const yellowNote = s.yellowCircle.filter(note => isInRange(note));
                if (yellowNote.length !== 0) {
                    const yellowExpiredCircle: createNote[] = yellowNote.map(n => playedDetector(n));
                    const yellowExpiredId = yellowExpiredCircle.map((note)=>note.id);
                    return { ...s, 
                        score: s.score + 1, 
                        circleExit: yellowExpiredCircle, 
                        circleArray: s.circleArray.filter(n => !yellowExpiredId.includes(n.id)),
                        yellowCircle: s.yellowCircle.filter(note => !isInRange(note))
                    }; 
                }else if (yellowNote.length === 0 && s.score > 0) {
                    return {...s, score: s.score - 1};
                } else {
                    noteSubject.next()
                }
            }
        } else if (e instanceof Tick) {
            return tick(s, e.elapsed); // Updating the game state based on the elapsed time.
        } else { // e is createNote
            // If the event is a createNote (which represents a new note being introduced into the game), 
            // the function adds this new note to the circleArray in the state.  
            return { ...s, circleArray: [...s.circleArray, e] }; 
        }
        return s;   
    };

    /**
     * Determines the x position of a note based on its pitch.
     *
     * @param pitch - The pitch of the note.
     * @returns The x position of the note as a string.
     */
    function getColour(pitch: number): String {
        const result = pitch % 4
        if (result === 0){
            return "green"
        }else if(result === 1){
            return "red"
        }else if(result === 2){
            return "blue"
        }else{
            return "yellow"
        }
    }

    /**
     * Determines the color of a note based on its pitch.
     *
     * @param pitch - The pitch of the note.
     * @returns The color of the note.
     */
    function getPosition(pitch: number){
        const result = pitch % 4
        if (result === 0){
            return "20%"
        }else if(result === 1){
            return "40%"
        }else if(result === 2){
            return "60%"
        }else{
            return "80%"
        }
    }

    const source$ = tick$
        .pipe(
            map(elapsed => new Tick(elapsed)),
            mergeWith(greenButtonDown$, greenButtonUp$, redButtonDown$, redButtonUp$, blueButtonDown$, blueButtonUp$, yellowButtonDown$, yellowButtonUp$, clock$),
            scan(reduceState, usableInitialState)
        )
        .subscribe((s: State) => {
            render(s);
        }); 
}

// The following simply runs your main function on window load.  Make sure to leave it in place.
// You should not need to change this, beware if you are.
if (typeof window !== "undefined") {
    // Load in the instruments and then start your game!
    const samples = SampleLibrary.load({
        instruments: [
            "bass-electric",
            "violin",
            "piano",
            "trumpet",
            "saxophone",
            "trombone",
            "flute",
        ], // SampleLibrary.list,
        baseUrl: "samples/",
    });

    const startGame = (contents: string) => {
        document.body.addEventListener(
            "mousedown",
            function () {
                main(contents, samples);
            },
            { once: true },
        );
    };

    const { protocol, hostname, port } = new URL(import.meta.url);
    const baseUrl = `${protocol}//${hostname}${port ? `:${port}` : ""}`;

    Tone.ToneAudioBuffer.loaded().then(() => {
        for (const instrument in samples) {
            samples[instrument].toDestination();
            samples[instrument].release = 0.5;
        }

        fetch(`${baseUrl}/assets/${Constants.SONG_NAME}.csv`)
            .then((response) => response.text())
            .then((text) => startGame(text))
            .catch((error) =>
                console.error("Error fetching the CSV file:", error),
            );
        
    });
}



